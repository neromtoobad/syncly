// Money Desk: the owner's bank statement read and reconciled (the Money Report core), then the money they spend
// again and again priced against the market (the Buy Smart core, held to 3 items and 1 seller check), in one
// report and a 2-page PDF they can keep or show a lender.
// moneyCore (read in code, reconcile, label, compute, CFO advice, QA) → Analyst picks up to 3 regular buys: the
// owner's own list first, then products the supplier narrations themselves name ("2 BAGS RICE 50KG"), each tied
// to what the statement shows they pay → buyCore prices them delivered and checks one seller (the one the owner
// names, else a risky best pick) inside $0.50 of tools → code works out the saving per unit and per month from
// the statement's own payments → report, PDF, transactions.csv, offers.csv. Every saving is code, never the model.
import { Job } from '../job.ts';
import { MODELS } from '../config.ts';
import { HOSTS, llm, parseJson } from '../tools.ts';
import { AISA } from '../sellers.ts';
import { MAIL_BUDGET_USD, MAIL_HOST } from '../mail.ts';
import { htmlToPdf } from '../browser.ts';
import type { BusinessDetails } from '../details.ts';
import { moneyCore, type MoneyCore } from './money-report.ts';
import { buyCore, qtyOf, stripQty, type BuyResult } from './buy-smart.ts';
import * as BP from './best-price.ts';

const BUY_BUDGET_USD = 0.5;
type Buy = { item: string; qty: number; who?: string; evidence: string; from: 'you' | 'statement'; paidUnit?: number; paidWhy: string; perMonth?: number; perMonthWhy?: string };

const money = (n: number, cur = '₦') => `${n < 0 ? '−' : ''}${cur}${Math.round(Math.abs(n)).toLocaleString('en-NG')}`;
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]+/g, ' ').trim();
const median = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : undefined; };

/** The owner's "what you buy" lines: item, quantity and the price they pay now, as typed. */
function ownerLines(text: string | undefined): { line: string; name: string; qty: number; price?: number }[] {
  return (text ?? '').split('\n').map((l) => l.replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, '').trim()).filter(Boolean).slice(0, 3).map((line) => {
    const price = BP.moneyAll(line, 'NGN').find((m) => m.currency === 'NGN')?.amount;
    const bare = line.replace(/(?:₦|NGN|N(?=\d))\s?[\d,]+(?:\.\d+)?\s*k?\b|\b[\d,]{4,}(?:\.\d+)?\s*(?:naira)?\b|\b\d+(?:\.\d+)?\s?k\b(?!g)/gi, ' ')
      .replace(/\b(at|for|each|per|a|an)\s*(?=$|[,;—–-])/gi, ' ').replace(/\s*[,;—–-]+\s*$/g, '').replace(/\s+/g, ' ').trim();
    return { line, name: stripQty(bare) || bare, qty: qtyOf(bare) ?? 1, price };
  });
}

/** Up to 3 regular buys: the owner's list first, then products the statement's narrations name. Code checks every
 *  pick against the words it came from and works out what they pay from the statement's own payments. */
async function regularBuys(job: Job, m: MoneyCore, d: BusinessDetails | undefined): Promise<{ buys: Buy[]; why: string }> {
  const own = ownerLines(d?.items);
  const sup = m.supplierSpend.map((s, i) => ({ i, who: s.who, per_month: Math.round(s.perMonth), payments: s.times, narrations: [...new Set(s.payments.map((p) => p.desc))].slice(0, 4) }));
  if (!own.length && !sup.length) return { buys: [], why: 'the statement shows no regular supplier payments, and you didn\'t list what you buy' };
  job.log('analyst', 'buys', `what ${m.biz} buys again and again: ${own.length ? `${own.length} from your list` : 'none listed'}, ${sup.length} supplier${sup.length === 1 ? '' : 's'} in the statement`);
  const r = parseJson<{ items?: { item?: string; qty?: number; supplier?: number | null; owner?: number | null; evidence?: string }[] }>(await llm(job, 'analyst', [
    { role: 'system', content: `You help ${m.biz} (${d?.offer ?? 'a small business'}) buy cheaper. Pick up to 3 things they buy again and again that a shop could quote a price for. The owner's own lines come first, one item each, named as they wrote it. Then, from the statement, only a product that a payment's narration itself names (e.g. "2 BAGS RICE 50KG" is a 50kg bag of rice, qty 2): never guess a product from a supplier's name alone, and never services (rent, wages, transfers, fees, airtime). For each owner line, also say which supplier in the statement it is bought from, if a narration clearly names the same product. Reply JSON only: {"items": [{"item": the product as a shop lists it, with its size (e.g. "50kg bag of rice"), "qty": units in one payment (a number written in the narration or owner line, else 1), "supplier": index of the supplier or null, "owner": index of the owner line or null, "evidence": the exact words of the narration or owner line that name the product}]}` },
    { role: 'user', content: JSON.stringify({ owner: own.map((o, i) => ({ i, line: o.line })), suppliers: sup }) },
  ], 'pick the regular buys to price', { model: MODELS.fast, maxTokens: 900, json: true, maxUsd: 0.02, dry: () => JSON.stringify(dryBuys(own, sup)) }), {});

  const buys: Buy[] = [];
  for (const x of (r.items ?? []).slice(0, 6)) {
    if (buys.length >= 3 || !x?.item || !x.evidence) continue;
    const o = typeof x.owner === 'number' ? own[x.owner] : undefined;
    const s = typeof x.supplier === 'number' ? m.supplierSpend[x.supplier] : undefined;
    const ev = flat(x.evidence);
    // the words must really be there: in the owner's line, or in that supplier's narrations
    const fromOwner = !!o && flat(o.line).includes(ev);
    const hits = s ? s.payments.filter((p) => flat(p.desc).includes(ev)) : [];
    if (!fromOwner && !hits.length) { job.log('auditor', 'skip', `"${x.item}": "${x.evidence}" is not in ${o ? 'your line' : s ? `${s.who}'s narrations` : 'the statement'}`); continue; }
    if (buys.some((b) => flat(b.item) === flat(x.item!))) continue;
    // quantity: the owner's line, or a number in the narration's own words; else 1
    const n = Math.round(Number(x.qty));
    const qty = fromOwner ? o!.qty : Number.isFinite(n) && n >= 1 && n <= 100 && (n === 1 || new RegExp(`\\b${n}\\b`).test(ev)) ? n : 1;
    const b: Buy = { item: fromOwner ? o!.name : String(x.item).slice(0, 60), qty, who: s?.who, evidence: x.evidence, from: fromOwner ? 'you' : 'statement', paidWhy: '' };
    // what they pay for one: the owner's figure, else the typical payment to that supplier for it, divided by the quantity
    if (fromOwner && o!.price) { b.paidUnit = o!.price / Math.max(1, o!.qty); b.paidWhy = `what you told us (${money(o!.price, m.cur)}${o!.qty > 1 ? ` for ${o!.qty}` : ''})`; }
    else if (hits.length) {
      const typical = median(hits.map((p) => p.amount))!;
      b.paidUnit = typical / qty;
      b.paidWhy = `your typical payment to ${s!.who} for it (${money(typical, m.cur)}${qty > 1 ? ` for ${qty}` : ''}, ${hits.length} payment${hits.length === 1 ? '' : 's'})`;
    } else b.paidWhy = 'not shown on the statement';
    if (hits.length) { b.perMonth = m.perMonth(hits.reduce((a, p) => a + p.amount, 0)); b.perMonthWhy = `${hits.length} payment${hits.length === 1 ? '' : 's'} to ${s!.who} in the statement`; }
    buys.push(b);
  }
  return { buys, why: buys.length ? '' : 'nothing on the statement names a product (only who was paid), and you didn\'t list what you buy' };
}

type Saving = { b: Buy; best?: BP.Offer; bestUnit?: number; beforeDelivery: boolean; perUnit?: number; perMonth?: number; verdict: 'cheaper' | 'already-best' | 'check-size' | 'no-price' | 'not-found' };

export const moneyDesk = {
  id: 'money-desk',
  name: 'Money Desk',
  priceUsd: 2,
  // ~$0.10 for the money report when the statement is read in code (up to $0.90 if the model has to read it),
  // then at most $0.50 for prices and one seller check
  policy: { budgetUsd: 0.9 + BUY_BUDGET_USD + MAIL_BUDGET_USD, allowHosts: [HOSTS.blockrun, HOSTS.orthogonal, HOSTS.apex, HOSTS.exa, AISA, ...(MAIL_HOST ? [MAIL_HOST] : [])] },

  async run(brief: string, opts: { orderId?: string; details?: BusinessDetails } = {}): Promise<Job> {
    const job = new Job(this.id, brief, this.policy, opts.orderId);
    try {
      const d = opts.details;
      // 1. The money: read in code, reconciled, labelled, every figure computed, the CFO's advice checked
      const m = await moneyCore(job, brief, opts);
      const cur = m.cur;

      // 2. What they buy again and again, and what they pay for it
      const { buys, why } = await regularBuys(job, m, d);

      // 3. The market price for each, delivered, and one seller check
      let b: BuyResult | undefined, buyFail = '';
      if (buys.length) {
        const where = d?.deliverTo || [d?.area, d?.city].filter(Boolean).join(', ');
        const lines = buys.map((x) => `${x.qty > 1 ? `${x.qty} × ` : ''}${x.item}`);
        const sellers = (d?.sellers ?? '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 1);
        const brief2 = [`To buy:\n${lines.map((l) => `- ${l}`).join('\n')}`, where && `Deliver to: ${where}`, sellers.length && `Sellers:\n- ${sellers[0]}`].filter(Boolean).join('\n');
        const left = Math.min(BUY_BUDGET_USD, this.policy.budgetUsd - MAIL_BUDGET_USD - job.spentUsd());
        try { b = await buyCore(job, brief2, { ...(d ?? {}), items: lines.join('\n'), deliverTo: where, sellers: sellers.join('\n') } as BusinessDetails, { maxItems: 3, maxListed: 1, maxChecks: 1, budgetUsd: left }); }
        catch (e: any) { buyFail = String(e?.message ?? e).slice(0, 160); job.log('scout', 'skip', `prices: ${buyFail}`); }
      }

      // 4. The saving, in code: their price per unit against the best delivered price per unit, times how many a month
      const savings: Saving[] = buys.map((x, i) => {
        const r = b?.results[i], best = r?.best;
        if (!best || best.total === undefined) return { b: x, beforeDelivery: false, verdict: 'not-found' };
        const bestUnit = best.total / x.qty, beforeDelivery = best.delivery === undefined;
        if (x.paidUnit === undefined) return { b: x, best, bestUnit, beforeDelivery, verdict: 'no-price' };
        const perUnit = x.paidUnit - bestUnit;
        if (perUnit < x.paidUnit * 0.02) return { b: x, best, bestUnit, beforeDelivery, perUnit, verdict: 'already-best' };
        // far below what they pay usually means a smaller size, another grade or a fake: shown, never counted as a saving
        if (bestUnit < x.paidUnit * 0.6) return { b: x, best, bestUnit, beforeDelivery, perUnit, verdict: 'check-size' };
        const units = x.perMonth !== undefined ? x.perMonth / x.paidUnit : undefined;
        return { b: x, best, bestUnit, beforeDelivery, perUnit, perMonth: units !== undefined ? perUnit * units : undefined, verdict: 'cheaper' };
      });
      const monthly = savings.reduce((a, s) => a + (s.perMonth ?? 0), 0);
      const check = b?.checks[0];

      // 5. The report: the first screen is what to do; the detail follows
      const where = (s: Saving) => (s.best ? BP.linkMd(BP.who(s.best), s.best.link) : '—');
      const buyRows = savings.map((s) => {
        const you = s.b.paidUnit !== undefined ? `${money(s.b.paidUnit, cur)} each` : '—';
        const best = s.bestUnit !== undefined ? `${money(s.bestUnit, cur)} each${s.beforeDelivery ? ' (before delivery)' : ''}` : 'none found';
        const save = s.verdict === 'cheaper' ? `${money(s.perUnit!, cur)} each${s.perMonth !== undefined ? ` · about ${money(s.perMonth, cur)} a month` : ''}` : s.verdict === 'already-best' ? 'you already pay the best price we found' : s.verdict === 'check-size' ? 'far below what you pay: check it is the same size and grade before counting on it' : s.verdict === 'no-price' ? 'tell us what you pay to compare' : '—';
        return `| ${BP.cell(`${s.b.item}${s.b.qty > 1 ? ` (you buy ${s.b.qty} at a time)` : ''}`)} | ${you} | ${best} | ${where(s)} | ${save} |`;
      });
      const buyActions = savings.filter((s) => s.verdict === 'cheaper').map((s) => `Ask ${s.b.who ?? 'your supplier'} to match ${money(s.bestUnit!, cur)} for the ${s.b.item}${s.beforeDelivery ? ' (plus delivery)' : ' delivered'}, or buy it from ${BP.who(s.best!)}${s.perMonth !== undefined ? `: about ${money(s.perMonth, cur)} a month back in your pocket` : ''}.`);
      const sellerLine = check ? `**Before you pay ${check.name}:** ${check.verdict} (${check.meaning.replace(/^\w/, (c) => c.toLowerCase())}). ${check.listed ? 'You named them.' : `They had the best price for ${check.items.map((i) => buys[i]?.item).filter(Boolean).join(' and ')}.`} The full check is below.` : '';

      const S = m.S;
      const md = [
        `# Money Desk: ${m.biz}`,
        S.line,
        S.summary,
        S.tiles,
        ['## Do this month', ...[...m.adv.actions, ...buyActions].slice(0, 7).map((a, i) => `${i + 1}. ${a}`)].join('\n'),
        sellerLine,
        buys.length ? [`## Buy it cheaper`, `What you buy again and again, against the best delivered price we found${b?.shop.where ? ` for ${b.shop.where}` : ''}.${monthly > 0 ? ` **About ${money(monthly, cur)} a month** if you buy the same amounts at the best prices.` : ''}`,
          `| What you buy | You pay | Best price we found | Where | Saving |\n|---|---|---|---|---|\n${buyRows.join('\n')}`,
          `_What you pay comes from ${[...new Set(savings.map((s) => s.b.paidWhy).filter((x) => x && x !== 'not shown on the statement'))].join('; ') || 'nothing we could see'}. A month's saving is worked out from how often the statement shows you buying it. Same size and kind only: check the brand and grade before you switch._`].join('\n\n')
          : `## Buy it cheaper\n\nWe didn't price anything: ${why}. Reply with the 3 things you buy most (with sizes and what you pay now) and we'll price them in a free revision.`,
        buyFail ? `> Prices could not be checked this time (${buyFail}). The money report above is complete.` : '',
        S.sees.join('\n'),
        '# The detail',
        S.byMonth.join('\n\n'), S.where.join('\n\n'), S.customers, S.suppliers, S.lapsed, S.recurring,
        ...(b ? [b.sections.picks, b.sections.before, b.sections.arrives] : []),
        [S.checked.join('\n'), ...(b ? [b.sections.method.replace(/^## How we checked\n\n/, '').trim()] : []), `- Savings are computed in code from the statement's payments and the offers we found; no AI wrote a figure.`].join('\n'),
        ...(b ? [b.sections.limits] : []),
        S.notes,
      ].filter(Boolean).join('\n\n');

      // 6. The PDF: 2 pages to keep, or show a lender
      const view = { m, savings, monthly, check, buys, why, where: b?.shop.where, date: new Date().toISOString().slice(0, 10) };
      let pdf: Awaited<ReturnType<typeof htmlToPdf>> | undefined;
      try {
        pdf = await htmlToPdf(deskHtml(view, false));
        if (pdf.overflow.length) pdf = await htmlToPdf(deskHtml(view, true));
      } catch (e: any) { job.log('producer', 'skip', `PDF: ${String(e?.message ?? e).slice(0, 120)}`); }
      if (pdf) { job.files.push({ name: 'money-desk.pdf', content: pdf.pdf }, ...pdf.pages.map((png, i) => ({ name: `money-desk-page-${i + 1}.png`, content: png }))); job.log('producer', 'pdf', `2-page PDF${pdf.overflow.length ? `; page ${pdf.overflow.join(', ')} still runs long` : ''}`); }
      job.files.push(...m.files, ...(b?.files ?? []).map((f) => (f.name === 'buy-smart-signals.json' ? { ...f, name: 'seller-check.json' } : f)));

      // 7. QA: the money report's own checks, the buying checks, and every saving shown traces to the code above
      const issues = [
        ...(b && b.qa?.verdict === 'revise' ? [`prices: ${b.qa.notes}`] : []),
        ...(pdf?.overflow.length ? [`the PDF's page ${pdf.overflow.join(', ')} runs past the bottom`] : []),
        ...(!pdf ? ['the PDF could not be made'] : []),
        ...(savings.some((s) => s.verdict === 'cheaper' && !(s.perUnit! > 0)) ? ['a saving is not positive'] : []),
      ];
      job.qa = {
        verdict: m.qa?.verdict === 'pass' && !issues.length ? 'pass' : 'revise',
        notes: [m.qa?.notes, ...issues].filter(Boolean).join(' | '),
        model: `reconciliation + rules${b ? ` · ${b.qa?.model ?? ''}` : ''}`,
      };
      job.log('auditor', 'check', issues.length ? issues.join('; ') : `the money reconciles and every saving traces to a payment and an offer (${savings.filter((s) => s.verdict === 'cheaper').length} cheaper, ${savings.filter((s) => s.verdict === 'already-best').length} already the best price)`);
      job.deliverable = md + '\n';
      job.status = 'delivered';
    } catch (e: any) {
      job.status = 'failed';
      job.error = String(e?.message ?? e);
      console.error('  ✗', job.error);
    }
    job.save();
    return job;
  },
};

const esc = (x: unknown) => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const mon = (m: string) => { const x = m.match(/^(\d{4})-(\d{2})$/); return x ? `${MONTHS[Number(x[2]) - 1]} ${x[1].slice(2)}` : esc(m); };
const longDate = (iso: string) => { const [y, m, d] = iso.split('-'); return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`; };

/** Two A4 pages in the house style (paper, deep green, one accent): the numbers and where the money goes; then
 *  what the CFO sees, what to do, the cheaper prices and the seller check. Plain HTML, system fonts, no network. */
export function deskHtml(v: { m: MoneyCore; savings: Saving[]; monthly: number; check?: BuyResult['checks'][number]; buys: Buy[]; why: string; where?: string; date: string }, tight: boolean): string {
  const { m } = v, cur = m.cur;
  const k = (n: number) => { const a = Math.abs(n), s = n < 0 ? '−' : ''; return a >= 1e6 ? `${s}${cur}${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)}m` : a >= 1000 ? `${s}${cur}${Math.round(a / 1000)}k` : `${s}${cur}${Math.round(a)}`; };
  const months = m.byMonth.slice(-6), max = Math.max(1, ...months.flatMap((x) => [x.in, x.out]));
  const cats = m.spendCats.slice(0, 6), cmax = Math.max(1, ...cats.map((c) => c[1]));
  const net = m.sumIn - m.sumOut;
  const [from, to] = String(m.facts.period).split(' to ');
  const tiles = [
    ['Money in', k(m.sumIn), 'from customers and others'], ['Money out', k(m.sumOut), 'not counting your own transfers'],
    ['Net', `${net >= 0 ? '+' : ''}${k(net)}`, net >= 0 ? 'more came in than went out' : 'more went out than came in'],
    m.runwayDays !== undefined ? ['Cash lasts', `${m.runwayDays} days`, 'at this spending, from the closing balance'] : ['Bank charges', k(m.charges), 'you could cut'],
  ];
  const list = (xs: [string, number][], verb: string) => xs.length ? xs.slice(0, 5).map(([w, n]) => `<li><span>${esc(w)}</span><b>${money(n, cur)}</b></li>`).join('') : `<li class="none">No ${verb} named on the statement</li>`;
  const actions = [...m.adv.actions].slice(0, 5);
  const cheap = v.savings.filter((s) => s.verdict === 'cheaper');
  const extra = cheap.slice(0, 2).map((s) => `Ask ${esc(s.b.who ?? 'your supplier')} to match ${money(s.bestUnit!, cur)} for the ${esc(s.b.item)}, or switch${s.perMonth !== undefined ? `: about ${money(s.perMonth, cur)} a month` : ''}.`);
  const vc = v.check?.verdict, vColour = vc === 'RED' ? '#b3261e' : vc === 'AMBER' ? '#a86a00' : '#2e7a38';
  const buyTable = v.buys.length ? `<table class="buy"><thead><tr><th>What you buy</th><th>You pay</th><th>Best we found</th><th>Saving</th></tr></thead><tbody>${v.savings.map((s) => `<tr><td><b>${esc(s.b.item)}</b>${s.best ? `<small>${esc(BP.short(BP.who(s.best), 40))}</small>` : ''}</td><td>${s.b.paidUnit !== undefined ? money(s.b.paidUnit, cur) : '—'}</td><td>${s.bestUnit !== undefined ? `${money(s.bestUnit, cur)}${s.beforeDelivery ? '<small>before delivery</small>' : '<small>delivered</small>'}` : 'none found'}</td><td class="${s.verdict === 'cheaper' ? 'save' : ''}">${s.verdict === 'cheaper' ? `${money(s.perUnit!, cur)} each${s.perMonth !== undefined ? `<small>about ${money(s.perMonth, cur)} a month</small>` : ''}` : s.verdict === 'already-best' ? '<small>you already pay the best price</small>' : s.verdict === 'check-size' ? '<small>far below your price: check the size and grade</small>' : s.verdict === 'no-price' ? '<small>tell us your price</small>' : '—'}</td></tr>`).join('')}</tbody></table>${v.monthly > 0 ? `<p class="total">About <b>${money(v.monthly, cur)} a month</b> if you buy the same amounts at these prices.</p>` : ''}` : `<p class="muted">Nothing was priced: ${esc(v.why)}. Reply with the 3 things you buy most and we'll price them.</p>`;
  const f = tight ? 0.9 : 1;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@page{size:A4;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Helvetica,Arial,sans-serif;color:#13271c;background:#fbf9f4;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{width:210mm;height:297mm;padding:${15 * f}mm 15mm ${12 * f}mm;display:flex;flex-direction:column;gap:${7 * f}mm;overflow:hidden;page-break-after:always;position:relative;background:#fbf9f4}
.page:last-child{page-break-after:auto}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:8mm}
.eyebrow{font-size:${9 * f}pt;letter-spacing:.12em;text-transform:uppercase;color:#2e7a38;font-weight:700}
h1{font-size:${24 * f}pt;letter-spacing:-.02em;line-height:1.1;margin-top:2mm}
.meta{font-size:${9.5 * f}pt;color:#5b6b60;margin-top:2mm}
.pill{display:inline-block;font-size:${8.5 * f}pt;font-weight:700;border-radius:99px;padding:1.2mm 3mm;background:#e3f1d9;color:#2e7a38;white-space:nowrap}
.pill.warn{background:#f8ead0;color:#a86a00}
.mark{width:11mm;height:11mm;border-radius:3mm;background:#0f2a1e;display:grid;place-items:center;flex:none}
.summary{font-size:${11.5 * f}pt;line-height:1.45}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:3mm}
.tile{background:#fff;border:1px solid #e7e2d6;border-radius:4mm;padding:3.5mm 4mm}
.tile span{font-size:${8.5 * f}pt;color:#5b6b60;display:block}
.tile b{font-size:${17 * f}pt;letter-spacing:-.02em;display:block;margin:1mm 0}
.tile small{font-size:${7.5 * f}pt;color:#8a958d}
h2{font-size:${12.5 * f}pt;letter-spacing:-.01em;margin-bottom:2.5mm}
.sub{font-size:${8.5 * f}pt;color:#5b6b60;margin:-1.5mm 0 3mm}
.chart{display:flex;gap:4mm;align-items:flex-end;height:${38 * f}mm;border-bottom:1.2px solid #d9d4c7;padding-top:6mm}
.m{flex:1;display:flex;flex-direction:column;align-items:center;height:100%}
.pair{flex:1;width:100%;display:flex;gap:1.2mm;align-items:flex-end}
.pair i{flex:1;border-radius:1.5mm 1.5mm 0 0;position:relative;min-height:.6mm}
.pair i b{position:absolute;top:-4.2mm;left:50%;transform:translateX(-50%);font-size:${7 * f}pt;font-style:normal;white-space:nowrap}
.in{background:#2e7a38}.out{background:#c8902f}
.m span{font-size:${8 * f}pt;color:#5b6b60;margin-top:1.5mm}
.legend{display:flex;gap:5mm;font-size:${8 * f}pt;color:#5b6b60;margin-top:2mm}.legend i{display:inline-block;width:2.6mm;height:2.6mm;border-radius:.8mm;margin-right:1.4mm;vertical-align:-.3mm}
.cats{display:flex;flex-direction:column;gap:2.2mm}
.c .l{display:flex;justify-content:space-between;gap:4mm;font-size:${9 * f}pt;margin-bottom:1mm}.c .l b{white-space:nowrap}
.t{height:2.6mm;background:#ece7db;border-radius:1mm;overflow:hidden}.t i{display:block;height:100%;background:#13271c;border-radius:1mm}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:6mm}
ul.who{list-style:none;display:flex;flex-direction:column;gap:1.6mm}ul.who li{display:flex;justify-content:space-between;gap:4mm;font-size:${9 * f}pt;border-bottom:1px dashed #e2dccf;padding-bottom:1.4mm}ul.who li span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}ul.who li.none{color:#8a958d}
ol.acts{counter-reset:a;list-style:none;display:flex;flex-direction:column;gap:2.4mm}
ol.acts li{counter-increment:a;position:relative;padding-left:9mm;font-size:${10 * f}pt;line-height:1.4}
ol.acts li::before{content:counter(a);position:absolute;left:0;top:.2mm;width:6mm;height:6mm;border-radius:50%;background:#0f2a1e;color:#a3e36a;font-size:${8.5 * f}pt;font-weight:700;display:grid;place-items:center}
ul.sees{display:flex;flex-direction:column;gap:2mm;padding-left:4.5mm}ul.sees li{font-size:${9.5 * f}pt;line-height:1.4}
table.buy{width:100%;border-collapse:collapse;font-size:${9 * f}pt}
table.buy th{text-align:left;font-size:${7.5 * f}pt;text-transform:uppercase;letter-spacing:.08em;color:#5b6b60;font-weight:700;padding:0 2mm 1.5mm 0;border-bottom:1.2px solid #d9d4c7}
table.buy td{padding:2mm 2mm 2mm 0;border-bottom:1px solid #ece7db;vertical-align:top}
table.buy td small{display:block;color:#5b6b60;font-size:${7.5 * f}pt;margin-top:.6mm}
table.buy td.save{color:#2e7a38;font-weight:700}
.total{font-size:${10 * f}pt;margin-top:2.5mm}
.verdict{display:flex;gap:4mm;align-items:center;background:#fff;border:1px solid #e7e2d6;border-radius:4mm;padding:3.5mm 4mm}
.verdict b.v{font-size:${11 * f}pt;color:#fff;border-radius:2mm;padding:1.5mm 3mm;letter-spacing:.04em}
.verdict p{font-size:${9.5 * f}pt;line-height:1.4}
.muted{color:#5b6b60;font-size:${9.5 * f}pt}
.how{font-size:${7.8 * f}pt;color:#5b6b60;line-height:1.45;border-top:1px solid #e2dccf;padding-top:3mm;margin-top:auto}
.foot{position:absolute;bottom:6mm;left:15mm;right:15mm;display:flex;justify-content:space-between;font-size:${7.5 * f}pt;color:#8a958d}
</style></head><body>
<section class="page">
  <div class="top"><div><div class="eyebrow">Money Desk</div><h1>${esc(m.biz)}</h1><div class="meta">${esc(longDate(from))} to ${esc(longDate(to))} · ${m.rows.length} transactions${m.header.bank ? ` · ${esc(m.header.bank)}` : ''}</div></div>
  <div style="display:flex;flex-direction:column;align-items:flex-end;gap:3mm"><span class="mark"><svg width="26" height="26" viewBox="0 0 48 48"><rect x="7" y="10.5" width="9" height="14" fill="#fff"/><rect x="32" y="24" width="9" height="13.5" fill="#fff"/><rect x="7" y="6" width="34" height="9" rx="4.5" fill="#fff"/><rect x="7" y="33" width="34" height="9" rx="4.5" fill="#fff"/><rect x="7" y="19.5" width="34" height="9" rx="4.5" fill="#A3E36A"/></svg></span><span class="pill${m.rec.ok ? '' : ' warn'}">${m.rec.ok ? 'Reconciled to the naira' : 'Not fully reconciled'}</span></div></div>
  <p class="summary">${esc(m.adv.summary)}</p>
  <div class="tiles">${tiles.map(([a, b, c]) => `<div class="tile"><span>${a}</span><b${a === 'Net' ? ` style="color:${net < 0 ? '#b3261e' : '#2e7a38'}"` : ''}>${b}</b><small>${c}</small></div>`).join('')}</div>
  ${months.length ? `<div><h2>In and out, by month</h2><div class="chart">${months.map((x) => `<div class="m"><div class="pair"><i class="in" style="height:${(x.in / max) * 100}%"><b>${k(x.in)}</b></i><i class="out" style="height:${(x.out / max) * 100}%"><b>${k(x.out)}</b></i></div><span>${mon(x.m)}</span></div>`).join('')}</div><div class="legend"><span><i class="in"></i>Money in</span><span><i class="out"></i>Money out</span><span>Transfers between your own accounts left out</span></div></div>` : ''}
  <div><h2>Where the money went</h2><div class="cats">${cats.map(([c, n]) => `<div class="c"><div class="l"><span>${esc(c)}</span><b>${money(n, cur)} · ${Math.round((n / Math.max(1, m.sumOut)) * 100)}%</b></div><div class="t"><i style="width:${Math.max(1.5, (n / cmax) * 100)}%"></i></div></div>`).join('')}</div></div>
  <div class="cols"><div><h2>Who pays you most</h2><ul class="who">${list(m.customers, 'customers')}</ul></div><div><h2>Who you pay most</h2><ul class="who">${list(m.suppliers, 'suppliers')}</ul></div></div>
  <div class="foot"><span>Money Desk · ${esc(m.biz)} · made ${esc(longDate(v.date))}</span><span>hiresyncly.site · page 1 of 2</span></div>
</section>
<section class="page">
  <div><div class="eyebrow">What to do this month</div></div>
  <ol class="acts">${[...actions, ...extra].slice(0, 6).map((a) => `<li>${esc(a)}</li>`).join('')}</ol>
  <div><h2>Buy it cheaper</h2><p class="sub">What you buy again and again, against the best price we found${v.where ? ` delivered to ${esc(v.where)}` : ''}. Same size and kind only.</p>${buyTable}</div>
  ${v.check ? `<div><h2>Before you pay ${esc(v.check.name)}</h2><div class="verdict"><b class="v" style="background:${vColour}">${esc(vc)}</b><p>${esc(v.check.meaning)}. ${v.check.listed ? 'You named this seller.' : 'They had the best price above.'} The full check, with every signal and its source, is in the report.</p></div></div>` : ''}
  <div><h2>What the CFO sees</h2><ul class="sees">${m.adv.findings.slice(0, 5).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
  <div class="how"><b>How this was checked.</b> ${esc(m.rec.ok ? `Reconciled: ${m.rec.note}.` : `Not fully reconciled: ${m.rec.note}.`)} Rows: ${esc(m.readBy.join('; '))}. Every figure is computed from the statement; the AI only labelled kinds of transaction and wrote the advice from the computed figures, and every amount it wrote was checked against them. Prices were found on ${esc(v.date)} and change; confirm them before you pay. Your statement is deleted once you accept or reject this report.</div>
  <div class="foot"><span>Money Desk · ${esc(m.biz)}</span><span>hiresyncly.site · page 2 of 2</span></div>
</section>
</body></html>`;
}

// demo-mode stand-in for the regular-buys pick: products named in the fixture narrations
function dryBuys(own: { line: string }[], sup: { i: number; narrations: string[] }[]) {
  const items: { item: string; qty: number; supplier: number | null; owner: number | null; evidence: string }[] = own.map((o, i) => ({ item: o.line, qty: 1, supplier: null, owner: i, evidence: o.line }));
  for (const s of sup) for (const n of s.narrations) {
    const rice = n.match(/(\d+) BAGS? RICE (\d+)KG/i), oil = n.match(/(\d+)L VEGETABLE OIL/i), gas = n.match(/([\d.]+)KG GAS/i);
    if (rice) items.push({ item: `${rice[2]}kg bag of rice`, qty: Number(rice[1]), supplier: s.i, owner: null, evidence: rice[0] });
    else if (oil) items.push({ item: `${oil[1]} litre vegetable oil`, qty: 1, supplier: s.i, owner: null, evidence: oil[0] });
    else if (gas) items.push({ item: `${gas[1]}kg gas refill`, qty: 1, supplier: s.i, owner: null, evidence: gas[0] });
  }
  return { items: items.slice(0, 3) };
}
