// The owner's own domain is $50 a year, paid in naira through Bachs from the site editor. Paying opens a year (or
// adds one to a year still running); while a year is paid the owner can connect, change or remove their domain as
// often as they like. 30 and 7 days before the year ends we email them; 14 days after it ends the domain comes off
// and the site goes back to its Syncly address (the owner keeps the domain itself; it's theirs, bought elsewhere).
//
// A payment counts only after the signed Bachs webhook AND a fresh look-up of the checkout at Bachs, matched to the
// site, the currency and the amount, and each checkout counts once.
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from './config.ts';
import { addDomain, checkDomain, domainsOn, dropDomain, parseDomain } from './domains.ts';
import { bachsReady, nairaFor, onPlainPayment, openCheckout, readCheckout } from './naira.ts';
import { domainView, editLinkFor, setDomain, sourceBySlug, saveSource, allSources, type SiteSource } from './site/edit.ts';
import { MAILER, PUBLIC_URL, resend } from './mail.ts';

export const DOMAIN_USD = 50;
const YEAR = 365 * 86400_000, GRACE = 14 * 86400_000, RENEW_WINDOW = 60 * 86400_000;
const PAY_MINUTES = 60; // an unpaid checkout is replaced after this

export type DomainPlan = { paidUntil: string; payments: { checkoutId: string; ngn: number; paidAt: string; chargeId?: string }[]; reminded?: string[] };
export type DomainCheckout = { checkoutId: string; url: string; ngn: number; host?: string; createdAt: string };

const paid = (s: SiteSource) => !!s.domainPlan && Date.parse(s.domainPlan.paidUntil) > Date.now();
const canRenew = (s: SiteSource) => !s.domainPlan || Date.parse(s.domainPlan.paidUntil) - Date.now() < RENEW_WINDOW;

/** What the editor's "Your domain" tab shows. */
export async function domainState(src: SiteSource, ready: boolean) {
  const price = await nairaFor(DOMAIN_USD).catch(() => null);
  const open = src.domainCheckout && Date.now() - Date.parse(src.domainCheckout.createdAt) < PAY_MINUTES * 60_000 ? src.domainCheckout : undefined;
  return {
    domain: domainView(src.domain) ?? null, url: src.url, ready,
    on: domainsOn() && bachsReady() && !!price,
    usd: DOMAIN_USD, ngn: open?.ngn ?? price?.ngn ?? null,
    paidUntil: src.domainPlan?.paidUntil ?? null, paid: paid(src), canRenew: canRenew(src),
    paying: open ? { host: open.host ?? null, since: open.createdAt } : null,
  };
}

/** Start paying for a year: a Bachs checkout for the naira price, remembered on the site. `host` is connected once it's paid. */
export async function payForDomain(src: SiteSource, input?: string): Promise<{ url: string; ngn: number }> {
  if (!bachsReady()) throw new Error('Paying for a domain isn’t switched on yet. Reply to your delivery email and we’ll set it up for you.');
  if (!canRenew(src)) throw new Error(`Your domain is paid until ${new Date(src.domainPlan!.paidUntil).toDateString()}. You can renew from 60 days before that.`);
  const host = input ? parseDomain(input).host : undefined; // a typo fails here, before anyone pays
  const price = await nairaFor(DOMAIN_USD);
  if (!price) throw new Error('We can’t get a naira price right now. Try again in a few minutes.');
  const c = await openCheckout({
    ngn: price.ngn, email: src.email, reference: `dom-${src.slug}-${Date.now().toString(36)}`,
    metadata: { kind: 'domain', slug: src.slug, ...(input ? { domain: String(input).slice(0, 200) } : {}), usd: DOMAIN_USD.toFixed(2) },
    successUrl: `${PUBLIC_URL}/edit/paid`, cancelUrl: `${PUBLIC_URL}/edit/paid?cancelled=1`,
  });
  saveSource({ ...src, domainCheckout: { checkoutId: c.checkoutId, url: c.url, ngn: price.ngn, host: input ? String(input).slice(0, 200) : undefined, createdAt: new Date().toISOString() } });
  console.log(`[domains] ${src.slug}: checkout ${c.checkoutId} for ₦${price.ngn}${host ? ` (${host})` : ''}`);
  return { url: c.url, ngn: price.ngn };
}

/** Connect (or change to) a domain on a paid year. */
export async function connectDomain(src: SiteSource, input: string): Promise<SiteSource> {
  if (!paid(src)) throw new Error('Pay for the year first, then your domain connects.');
  const { host } = parseDomain(input);
  if (src.domain?.host === host) return setDomain(src, await checkDomain(src.domain));
  const dom = await addDomain(input);
  if (src.domain) await dropDomain(src.domain).catch((e) => console.error(`[domains] drop old ${src.domain!.host}: ${e?.message ?? e}`));
  console.log(`[domains] ${src.slug} -> ${dom.host} (${dom.status})`);
  return setDomain(src, dom);
}

const ledger = (row: object) => { const d = join(DATA_DIR, 'bachs'); mkdirSync(d, { recursive: true }); appendFileSync(join(d, 'domain-payments.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...row }) + '\n'); };

// A verified Bachs event for a domain checkout: look it up, check it, add the year, connect the domain if one was typed.
const working = new Set<string>();
onPlainPayment('domain', async (d: any) => {
  const checkoutId = String(d.checkout_id ?? '');
  if (!checkoutId || working.has(checkoutId)) return 'busy';
  working.add(checkoutId);
  try {
    const c = await readCheckout(checkoutId);
    const status = String(c.status ?? '').toLowerCase();
    if (status === 'open' || status === 'expired') return `checkout still ${status}`;
    const slug = String(c.metadata?.slug ?? d.metadata?.slug ?? '');
    let src = sourceBySlug(slug);
    if (!src) { ledger({ checkoutId, slug, problem: 'no such site' }); return 'no such site'; }
    if (src.domainPlan?.payments.some((p) => p.checkoutId === checkoutId)) return 'already counted';
    const want = src.domainCheckout?.checkoutId === checkoutId ? src.domainCheckout.ngn : Number(c.amount ?? 0);
    const currency = String(d.currency ?? c.currency ?? '').toUpperCase(), amount = Number(d.settlement_amount ?? d.amount ?? c.amount);
    if (currency !== 'NGN' || !(amount >= want - 1) || !(want > 0)) { ledger({ checkoutId, slug, problem: `amount ${amount} ${currency} for ₦${want}` }); return 'amount mismatch'; }
    const from = Math.max(Date.now(), src.domainPlan ? Date.parse(src.domainPlan.paidUntil) : 0);
    const pay = { checkoutId, ngn: amount, paidAt: new Date().toISOString(), chargeId: String(d.charge_id ?? c.payment_id ?? '') || undefined };
    src = { ...src, domainPlan: { paidUntil: new Date(from + YEAR).toISOString(), payments: [...(src.domainPlan?.payments ?? []), pay], reminded: [] }, domainCheckout: undefined };
    saveSource(src);
    ledger({ checkoutId, slug, ngn: amount, paidUntil: src.domainPlan!.paidUntil });
    console.log(`[domains] ${slug} paid ₦${amount}; paid until ${src.domainPlan!.paidUntil}`);
    const typed = String(c.metadata?.domain ?? d.metadata?.domain ?? '');
    if (typed && !src.domain) await connectDomain(src, typed).catch((e) => console.error(`[domains] connect after payment ${slug}: ${e?.message ?? e}`));
    return 'paid';
  } finally { working.delete(checkoutId); }
});

async function mail(src: SiteSource, subject: string, lines: string[]) {
  if (MAILER !== 'resend' || !src.email) return;
  const edit = src.orderId ? editLinkFor(src.orderId, PUBLIC_URL) : undefined;
  const all = [...lines, ...(edit ? [`Your site editor: ${edit}`] : []), 'Syncly'];
  await resend({ to: src.email, subject, text: all.join('\n\n'), html: `<div style="font:15px/1.55 system-ui,sans-serif;color:#1d2321;max-width:520px">${all.map((l) => `<p>${l.replace(/(https:\/\/\S+)/g, '<a href="$1" style="color:#17473b">$1</a>')}</p>`).join('')}</div>` })
    .catch((e) => console.error(`[domains] email ${src.slug}: ${e?.message ?? e}`));
}

/** Every 10 minutes: check domains waiting on their records (for two weeks), remind before the year ends, and take
 *  a domain off 14 days after an unpaid year ends. */
export async function domainTick() {
  for (const s of allSources()) {
    let src = s;
    const d = src.domain;
    try {
      if (d?.status === 'pending' && domainsOn() && Date.now() - Date.parse(d.addedAt) < 14 * 86400_000) {
        src = setDomain(src, await checkDomain(d));
        if (src.domain?.status === 'live') {
          console.log(`[domains] ${src.slug} is live at ${d.host}`);
          await mail(src, `${src.facts.name} is live at ${d.host}`, [`Your site is live at https://${d.host}`, 'Your Google listing, link previews and QR posters now use this address. Your old Syncly link still works.']);
        }
      }
      const plan = src.domainPlan;
      if (!plan) continue;
      const left = Date.parse(plan.paidUntil) - Date.now();
      for (const days of [30, 7]) {
        const key = `${days}d:${plan.paidUntil}`;
        if (left > 0 && left < days * 86400_000 && src.domain && !plan.reminded?.includes(key)) {
          src = { ...src, domainPlan: { ...plan, reminded: [...(plan.reminded ?? []), key] } };
          saveSource(src);
          await mail(src, `Your domain ${src.domain.host} renews by ${new Date(plan.paidUntil).toDateString()}`, [`The year you paid for ${src.domain.host} ends on ${new Date(plan.paidUntil).toDateString()}. Renew it from your site editor, under “Your domain”: another year is $${DOMAIN_USD}, paid in naira.`, 'If you don’t renew, your site goes back to its Syncly address two weeks after that date. Your domain stays yours.']);
          break;
        }
      }
      if (left < -GRACE && src.domain) {
        const gone = src.domain.host;
        await dropDomain(src.domain);
        src = setDomain(src, undefined);
        console.log(`[domains] ${src.slug}: year ended, took ${gone} off`);
        await mail(src, `${gone} is no longer connected`, [`The year you paid for ${gone} ended, so your site is back at ${src.url}.`, `To put it back on ${gone}, pay for a new year from your site editor, under “Your domain”.`]);
      }
    } catch (e: any) { console.error(`[domains] tick ${src.slug}: ${e?.message ?? e}`); }
  }
}
