// The Messenger emails every delivery to the customer.
//   RESEND_API_KEY set:         Resend, from MAIL_FROM (default "Syncly <hello@hiresyncly.site>"); used whenever
//                               the key is there, unless AgentMail is asked for by name
//   OUTLAY_MAIL=aisa (default without Resend): AgentMail via AIsa, paid by x402 from the Messenger's Gateway
//                               balance (a line on the job's receipt): 0.10 USDC for the mailbox once, 0.10 per email
//   OUTLAY_MAIL=orthogonal:     AgentMail via Orthogonal, 2 USDC a month for the mailbox, 0.01 per email
//                               (too big for a job's budget: open it once yourself and set OUTLAY_MAIL_INBOX)
//   OUTLAY_MAIL=off:            no emails unless Resend is set up (the job page is still the delivery)
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { marked } from 'marked';
import { DATA_DIR, DRY } from './config.ts';
import { buy } from './x402.ts';
import type { Job } from './job.ts';
import type { Order } from './orders.ts';
import { editLinkFor } from './site/edit.ts';
import { teaser } from './release.ts';
import { issueCode } from './referrals.ts';

const PRESETS = {
  aisa: { vendor: 'AgentMail (AIsa)', base: 'https://api.aisa.one/apis/v2/agentmail', inboxUsd: 0.1, sendUsd: 0.1 },
  orthogonal: { vendor: 'AgentMail (Orthogonal)', base: 'https://np.orthogonal.com/agentmail/v0', inboxUsd: 2, sendUsd: 0.01 },
} as const;
const want = process.env.OUTLAY_MAIL;
const RESEND_KEY = process.env.RESEND_API_KEY?.trim() || undefined;
export const MAIL_FROM = process.env.MAIL_FROM?.trim() || 'Syncly <hello@hiresyncly.site>';
export const MAILER: 'resend' | 'agentmail' | null = want === 'aisa' || want === 'orthogonal' ? 'agentmail' : RESEND_KEY ? 'resend' : want === 'off' ? null : 'agentmail';
/** AgentMail's x402 seller, when that is the mailer (Resend is a plain API, outside the agents' budgets). */
export const MAIL = MAILER === 'agentmail' ? PRESETS[(want ?? 'aisa') as keyof typeof PRESETS] ?? PRESETS.aisa : null;
export const MAIL_HOST = MAIL ? new URL(MAIL.base).host : '';
/** Mail costs each service's budget must leave room for: the per-email price plus the one-off mailbox. */
export const MAIL_BUDGET_USD = MAIL ? MAIL.sendUsd + Math.min(MAIL.inboxUsd, 0.1) : 0;

export const PUBLIC_URL = process.env.OUTLAY_PUBLIC_URL ?? 'https://hiresyncly.site';
const SERVICE: Record<string, string> = {
  'research-brief': 'Market Research', 'find-customers': 'Find Customers', 'money-report': 'Money Report', 'money-desk': 'Money Desk', 'flyers': 'Flyers & Price Lists', 'content-kit': 'Content Kit', 'ad-campaign': 'Ad Campaign', 'local-business-finder': 'Local Business Finder', 'lead-list': 'Lead List',
  'content-pack': 'Social Media Posts', website: 'Business Website', 'motion-ad': 'Promo Video', 'video-ad': 'Video Ad',
  'ai-answer-audit': 'AI Answer Audit', 'best-price': 'Best Price Finder', 'vendor-check': 'Check Before You Pay',
  'ad-launch': 'Ad Campaign', 'product-photos': 'Product Photos', 'get-found': 'Market & Google Report', 'get-customers': 'Get Customers', 'buy-smart': 'Best Price & Seller Check',
};
export const maskEmail = (e: string) => e.replace(/^(.).*(@.*)$/, '$1•••$2');

// The mailbox is opened once (paid by the first job that needs it) and remembered on the data volume.
const boxFile = () => join(DATA_DIR, 'mailbox.json');
let opening: Promise<string> | null = null;
let demoBox: string | undefined; // demo mode "opens" it once per run, in memory only
function mailbox(job: Job): Promise<string> {
  if (process.env.OUTLAY_MAIL_INBOX) return Promise.resolve(process.env.OUTLAY_MAIL_INBOX);
  if (demoBox) return Promise.resolve(demoBox);
  if (existsSync(boxFile())) return Promise.resolve(JSON.parse(readFileSync(boxFile(), 'utf8')).inbox_id);
  return (opening ??= (async () => {
    const r = await buy<{ inbox_id?: string; id?: string }>(job, {
      agent: 'messenger', vendor: MAIL!.vendor, url: `${MAIL!.base}/inboxes`, body: { username: 'syncly', display_name: 'Syncly' },
      reason: "open Syncly's mailbox (once, for every delivery after this one)", maxUsd: MAIL!.inboxUsd * 1.05, expectUsd: MAIL!.inboxUsd,
      dryData: () => ({ inbox_id: 'syncly@agentmail.to' }),
    });
    const id = r.inbox_id ?? r.id;
    if (!id) throw new Error('the mail service did not return a mailbox');
    if (job.receipt.at(-1)?.dry) demoBox = id;
    else { mkdirSync(DATA_DIR, { recursive: true }); writeFileSync(boxFile(), JSON.stringify({ inbox_id: id, vendor: MAIL!.vendor, at: new Date().toISOString() })); }
    return id;
  })().finally(() => { opening = null; }));
}

// Scraped names and addresses end up in deliverables; neutralise any HTML before rendering the email.
// Mail apps ignore stylesheets, so tables get inline styles.
const render = (md: string) => (marked.parse(md.replace(/</g, '&lt;'), { async: false }) as string)
  .replace(/<table>/g, '<table style="border-collapse:collapse;width:100%;font-size:13px">')
  .replace(/<th([ >])/g, '<th style="text-align:left;padding:6px 8px;border-bottom:2px solid #ddd4c2"$1')
  .replace(/<td([ >])/g, '<td style="padding:6px 8px;border-bottom:1px solid #ebe5d8;vertical-align:top"$1');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function compose(job: Pick<Job, 'deliverable' | 'files'>, o: Order) {
  const link = `${PUBLIC_URL}/job/${o.id}${o.customerKey ?? o.privateKey ? `?k=${o.customerKey ?? o.privateKey}` : ''}`; // a private report opens only with its key
  const edit = o.service === 'website' ? editLinkFor(o.id, PUBLIC_URL) : undefined;
  const name = SERVICE[o.service] ?? o.service;
  const revised = o.revisionNote !== undefined;
  // A paid job is the customer's once they accept: until then the email carries the same preview as the job page.
  const locked = o.payment?.mode === 'escrow' && o.status !== 'accepted';
  const body = locked ? teaser(job.deliverable, 'work') : job.deliverable;
  // A subject is one line (Resend refuses a newline, and form briefs have several): the business name, or the brief's start.
  const about = String((o as any).details?.name || o.brief).replace(/\s+/g, ' ').trim();
  const brief = about.length > 70 ? about.slice(0, 68) + '…' : about;
  const decide = o.naira && o.escrow
    ? `You paid ₦${o.naira.ngn.toLocaleString('en-NG')}. On the job page (open it with the button in this email), accept the work, ask for your one free revision, or reject it and get your naira back in full, plus a ₦${Math.round(o.quote.bondUsd * o.naira.rate).toLocaleString('en-NG')} bond. Silence for 48 hours counts as acceptance.`
    : o.escrow
    ? `Your ${o.quote.priceUsd.toFixed(2)} USDC is waiting in escrow on Arc. On the job page, from the wallet that paid, accept to release it, ask for your one free revision, or reject it and get it back plus a ${o.quote.bondUsd.toFixed(2)} USDC bond. Silence for 48 hours counts as acceptance.`
    : o.quote.promo
      ? (o.quote.reasons?.some((r) => /^On the house/.test(r)) ? 'This one is a free redo, on us. Tell us on the job page if it is right this time.'
        : o.referral?.kind === 'invited' ? `This one is free with promo code ${o.referral.code}. Accept it on the job page if it's good: the friend who sent the code then gets a free job too.`
        : o.referral?.kind === 'reward' ? 'This one is free: you earned it by referring a business to Syncly. Tell us on the job page if it was good.'
        : 'This one was your free first job. Tell us on the job page if it was good.')
      : 'Accept, revise or reject it on the job page.';
  const unlock = locked ? ' What you see here and on the job page is a preview; the full work and the full-quality files are emailed to you the moment you accept.' : '';
  const subject = `${revised ? 'Revised: ' : ''}your ${name} is ready · ${brief}`;
  const text = `The Syncly team finished your job.\n\n"${o.brief}"\n\n${body}\n\n${edit ? `Edit your site yourself (prices, hours, menu, Chowdeck and payment links, bank details, photos, colours): ${edit}\nKeep this link to yourself: anyone with it can change your site.\n\n` : ''}${decide}${unlock}\n${link}\n\nYour job page shows every step the team took. ${MAIL ? 'This email was sent and paid for by our Messenger agent, in USDC on Arc.' : 'This email was sent by our Messenger agent.'}\n`;
  const html = `<div style="background:#faf7f1;padding:28px 12px;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#1b1a17">
<div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #ebe5d8;border-radius:18px;padding:28px">
<div style="font-family:Georgia,serif;letter-spacing:.18em;font-size:14px;color:#17473b;margin-bottom:18px">SYNCLY</div>
<p style="font-size:16px;margin:0 0 6px">The team finished your ${esc(name)}${revised ? ', revised with your note' : ''}.</p>
<p style="font-size:14px;color:#4b4841;margin:0 0 18px">"${esc(o.brief)}"</p>
<p style="margin:0 0 22px"><a href="${link}" style="display:inline-block;background:#17473b;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600;font-size:14px">Review &amp; decide →</a></p>
<div style="font-size:14px;line-height:1.55;border-top:1px solid #ebe5d8;padding-top:14px">${render(body)}</div>
${edit ? `<div style="border:1px solid #cfe0d8;background:#f1f7f4;border-radius:14px;padding:14px 16px;margin:18px 0 0"><p style="font-size:14px;margin:0 0 8px;font-weight:600">Edit your site yourself</p><p style="font-size:13.5px;color:#4b4841;margin:0 0 12px">Prices, hours, your menu, your Chowdeck, Glovo, Paystack or booking link, bank details for transfers, photos and colours. Changes go live in seconds, and you can undo.</p><a href="${edit}" style="display:inline-block;background:#fff;color:#17473b;border:1px solid #17473b;text-decoration:none;padding:9px 16px;border-radius:999px;font-weight:600;font-size:13.5px">Open your site editor →</a><p style="font-size:12px;color:#847d70;margin:10px 0 0">Keep this link to yourself: anyone with it can change your site.</p></div>` : ''}
<p style="font-size:13.5px;color:#4b4841;background:#f3eee4;border-radius:12px;padding:12px 14px;margin:18px 0 0">${esc(decide + unlock)}</p>
<p style="font-size:12px;color:#847d70;margin:18px 0 0">Your <a href="${link}" style="color:#17473b">job page</a> shows every step the team took. ${MAIL ? 'This email was sent, and paid for, by our Messenger agent in USDC on Arc.' : 'This email was sent by our Messenger agent.'}</p>
</div></div>`;
  // Text files ride along; images, video and sites are linked from the order page instead (mail size).
  // A paid job's files are the customer's once they accept, so its delivery email carries none.
  const attachments = locked ? [] : textAttachments(job.files);
  return { subject, text, html, attachments };
}

const textAttachments = (files: { name: string; content: string | Buffer }[]) => files.filter((f) => typeof f.content === 'string' && f.content.length < 2_000_000)
  .map((f) => ({ filename: f.name, content_type: f.name.endsWith('.csv') ? 'text/csv' : 'text/plain', content: Buffer.from(f.content).toString('base64') }));

/** Once a paid job is accepted: its files are the customer's, so the Messenger sends them, with the download links. */
export async function emailRelease(o: Order, dir: string) {
  if (MAILER !== 'resend' || !existsSync(dir)) return;
  const name = SERVICE[o.service] ?? o.service, link = `${PUBLIC_URL}/job/${o.id}${o.customerKey ?? o.privateKey ? `?k=${o.customerKey ?? o.privateKey}` : ''}`;
  const all = readdirSync(dir).filter((f) => !f.startsWith('preview-') && f !== 'job.json' && f !== 'deliverable.md');
  const deliverable = existsSync(join(dir, 'deliverable.md')) ? readFileSync(join(dir, 'deliverable.md'), 'utf8') : '';
  const texts = all.filter((f) => /\.(md|csv|html|txt|json)$/i.test(f)).map((f) => ({ name: f, content: readFileSync(join(dir, f), 'utf8') }));
  if (deliverable.trim()) texts.unshift({ name: `${o.service}-${o.id}.md`, content: deliverable });
  const media = all.filter((f) => !/\.(md|csv|html|txt|json)$/i.test(f));
  const url = (f: string) => `${PUBLIC_URL}/api/orders/${o.id}/files/${f}?download${o.privateKey ? `&k=${o.privateKey}` : ''}`;
  const about = String((o as any).details?.name || o.brief).replace(/\s+/g, ' ').trim();
  const subject = `Your ${name} is yours · ${about.length > 60 ? about.slice(0, 58) + '…' : about}`;
  const code = issueCode(o.email);
  const refer = code ? `Know another business that needs this? Send them your promo code ${code}. Their first job is free, and when they accept it, your next job is free too. Link: ${PUBLIC_URL}/?ref=${code}` : '';
  const text = `Thanks for accepting the work. Your files are unlocked in full quality:\n\n${media.map((f) => `${f}: ${url(f)}`).join('\n')}${texts.length ? `\n\nAttached: ${texts.map((t) => t.name).join(', ')}` : ''}\n\nThey stay on your job page too: ${link}\n${refer ? `\n${refer}\n` : ''}${deliverable.trim() ? `\n---\n\n${deliverable}\n` : ''}`;
  const html = `<div style="background:#faf7f1;padding:28px 12px;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#1b1a17"><div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #ebe5d8;border-radius:18px;padding:28px">
<div style="font-family:Georgia,serif;letter-spacing:.18em;font-size:14px;color:#17473b;margin-bottom:18px">SYNCLY</div>
<p style="font-size:16px;margin:0 0 14px">Thanks for accepting the work. Your ${esc(name)} is unlocked in full quality.</p>
${media.map((f) => `<p style="margin:0 0 10px"><a href="${url(f)}" style="display:inline-block;background:#17473b;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-weight:600;font-size:14px">Download ${esc(f)} ↓</a></p>`).join('')}
${texts.length ? `<p style="font-size:13.5px;color:#4b4841">Attached: ${texts.map((t) => esc(t.name)).join(', ')}</p>` : ''}
${code ? referBox(code) : ''}
${deliverable.trim() ? `<div style="font-size:14px;line-height:1.55;border-top:1px solid #ebe5d8;padding-top:14px;margin-top:18px">${render(deliverable)}</div>` : ''}
<p style="font-size:12px;color:#847d70;margin:18px 0 0">Everything stays on your <a href="${link}" style="color:#17473b">job page</a> too.</p></div></div>`;
  const attachments = textAttachments(texts).map(({ filename, content }) => ({ filename, content }));
  try { await resend({ to: o.email, subject, text, html, attachments }); }
  catch (e: any) { console.error(`release email ${o.id}: ${e?.message ?? e}`); }
}

/** The customer's promo code, as a card: a friend's first job free, and theirs too once the friend accepts. */
const referBox = (code: string) => `<div style="background:#f3f7ee;border:1px solid #d9e6cc;border-radius:14px;padding:16px 18px;margin:18px 0 0">
<p style="font-size:14px;margin:0 0 6px;color:#17473b;font-weight:600">Get a free job for every business you send us</p>
<p style="font-size:13.5px;margin:0 0 10px;color:#4b4841">Share your promo code. Their first job is free, and when they accept it, your next job is free too.</p>
<p style="margin:0"><span style="font-family:Menlo,Consolas,monospace;font-size:18px;letter-spacing:.08em;background:#fff;border:1px dashed #17473b;border-radius:8px;padding:6px 12px;color:#17473b">${esc(code)}</span>
<a href="${PUBLIC_URL}/?ref=${encodeURIComponent(code)}" style="font-size:13px;color:#17473b;margin-left:10px">${PUBLIC_URL.replace(/^https?:\/\//, '')}/?ref=${esc(code)}</a></p></div>`;

/** A customer asked for their promo code (on /refer): it goes to their own inbox, never onto the page. */
export async function emailReferralCode(to: string, r: { code: string; left: number; pending: number; earned: number }) {
  if (MAILER !== 'resend') throw new Error('Email is not set up right now. Try again later.');
  const link = `${PUBLIC_URL}/?ref=${encodeURIComponent(r.code)}`;
  const status = `${r.left > 0 ? `You have ${r.left} free job${r.left === 1 ? '' : 's'} waiting: order with this email and the CFO applies it. ` : ''}${r.pending > 0 ? `${r.pending} business${r.pending === 1 ? '' : 'es'} ordered with your code and ${r.pending === 1 ? "hasn't" : "haven't"} accepted yet. ` : ''}`;
  const text = `Your Syncly promo code is ${r.code}.\n\nSend it to another business: their first job is free, and when they accept the work, your next job is free too.\n\nShare this link and the code fills itself in: ${link}\n\n${status}`;
  const html = `<div style="background:#faf7f1;padding:28px 12px;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#1b1a17"><div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #ebe5d8;border-radius:18px;padding:28px">
<div style="font-family:Georgia,serif;letter-spacing:.18em;font-size:14px;color:#17473b;margin-bottom:18px">SYNCLY</div>
<p style="font-size:16px;margin:0 0 4px">Here's your promo code.</p>
${referBox(r.code)}
${status ? `<p style="font-size:14px;margin:16px 0 0;color:#4b4841">${esc(status)}</p>` : ''}
<p style="margin:18px 0 0"><a href="https://wa.me/?text=${encodeURIComponent(`I use Syncly: AI agents make websites, promo videos and flyers for small businesses, and you only pay if you like the work. Use my code ${r.code} and your first job is free: ${link}`)}" style="display:inline-block;background:#17473b;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-weight:600;font-size:14px">Share on WhatsApp</a></p></div></div>`;
  await resend({ to, subject: `Your Syncly promo code: ${r.code}`, text, html });
}

/** A business the customer referred accepted its free job: the customer has a free job waiting. */
export async function emailReferralEarned(to: string, friend: Order, left: number) {
  if (MAILER !== 'resend') return;
  const who = String((friend as any).details?.name || 'A business you referred').replace(/\s+/g, ' ').trim().slice(0, 60);
  const subject = `${who} used your code: your next job is free`;
  const text = `${who} ordered with your promo code and accepted the work. Your next Syncly job is free (${left} free job${left === 1 ? '' : 's'} waiting). Order with the same email and the CFO applies it for you: ${PUBLIC_URL}/#services`;
  const html = `<div style="background:#faf7f1;padding:28px 12px;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#1b1a17"><div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #ebe5d8;border-radius:18px;padding:28px">
<div style="font-family:Georgia,serif;letter-spacing:.18em;font-size:14px;color:#17473b;margin-bottom:18px">SYNCLY</div>
<p style="font-size:16px;margin:0 0 14px"><b>${esc(who)}</b> ordered with your promo code and accepted the work. Thank you for sending them.</p>
<p style="font-size:15px;margin:0 0 18px">Your next job is free: ${left} free job${left === 1 ? '' : 's'} waiting. Order with this email and the CFO applies it for you.</p>
<p style="margin:0"><a href="${PUBLIC_URL}/#services" style="display:inline-block;background:#17473b;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-weight:600;font-size:14px">Pick your free job →</a></p></div></div>`;
  try { await resend({ to, subject, text, html }); }
  catch (e: any) { console.error(`referral email ${friend.id}: ${e?.message ?? e}`); }
}

/** Send one email through Resend. Demo mode never sends. */
export async function resend(m: { to: string; subject: string; text: string; html: string; attachments?: { filename: string; content: string }[] }): Promise<{ id: string }> {
  if (!RESEND_KEY) throw new Error('Resend is not set up (RESEND_API_KEY)');
  if (DRY) return { id: 'demo-not-sent' };
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { authorization: `Bearer ${RESEND_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: MAIL_FROM, to: [m.to], subject: m.subject, text: m.text, html: m.html, ...(process.env.MAIL_REPLY_TO ? { reply_to: process.env.MAIL_REPLY_TO } : {}), ...(m.attachments?.length ? { attachments: m.attachments } : {}) }),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Resend ${r.status}: ${j?.message ?? j?.name ?? 'send failed'}`);
  return { id: String(j?.id ?? '') };
}

/** Email the delivery. Never fails the job: a problem is logged on the job and the page still has everything. */
export async function emailDelivery(job: Job, o: Order) {
  if (!MAILER || job.status !== 'delivered') return;
  const to = maskEmail(o.email);
  try {
    job.log('messenger', 'email', `sending the delivery to ${to}`);
    if (MAILER === 'resend') {
      const { subject, text, html, attachments } = compose(job, o);
      const r = await resend({ to: o.email, subject, text, html, attachments: attachments.map(({ filename, content }) => ({ filename, content })) });
      job.log('messenger', 'emailed', `delivered to ${to}${DRY ? ' (demo: not really sent)' : ` (${r.id.slice(0, 8)})`}`);
      job.save();
      return;
    }
    const inbox = await mailbox(job);
    const { subject, text, html, attachments } = compose(job, o);
    await buy(job, {
      agent: 'messenger', vendor: MAIL!.vendor, url: `${MAIL!.base}/inboxes/${encodeURIComponent(inbox)}/messages/send`,
      body: { to: [o.email], subject, text, html, attachments },
      reason: `email the delivery to ${to}`, maxUsd: MAIL!.sendUsd * 1.05, expectUsd: MAIL!.sendUsd,
      dryData: () => ({ message_id: 'dry-run' }),
    });
    job.log('messenger', 'emailed', `delivered to ${to}`);
  } catch (e: any) {
    job.log('messenger', 'email failed', `${String(e?.message ?? e).slice(0, 90)}. The job page has everything.`);
  }
  job.save();
}
