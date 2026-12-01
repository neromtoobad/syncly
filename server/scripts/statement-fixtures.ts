// Builds the statement fixtures the parser is tested on (scripts/statement-test.ts): one made-up business's
// three months of banking, written out the way six banks and fintechs print it. PDFs are rendered in Chrome and
// read back with unpdf exactly as an upload is, so the text has the same line breaks a real PDF gives.
// The ledger is the ground truth: each fixture's .expect.json holds its row count, totals and balances.
//   node scripts/statement-fixtures.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractText, getDocumentProxy } from 'unpdf';
import { launch } from '../src/browser.ts';

const OUT = join(import.meta.dirname, '..', 'src', 'statement-fixtures');
mkdirSync(OUT, { recursive: true });

// a seeded random, so the fixtures never change between runs
let seed = 20260801;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const ref = (n = 12) => Array.from({ length: n }, () => Math.floor(rnd() * 10)).join('');

type L = { date: string; time: string; desc: string; who: string; in: number; out: number; balance: number };
const OPENING = 182_450.25;
function ledger(): L[] {
  const rows: Omit<L, 'balance'>[] = [];
  const customers = ['ADAEZE OKORO', 'BLESSING ADEYEMI', 'GREENFIELD SCHOOLS LTD', 'KEMI BELLO', 'HALIMA SANI', 'TOBI EVENTS', 'CHIDI NWOSU', 'ROYAL HALL ABUJA'];
  const day = (m: number, d: number) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  for (const m of [8, 9, 10]) {
    for (let d = 1; d <= (m === 9 ? 30 : 31); d++) {
      const date = day(m, d), t = () => `${String(8 + Math.floor(rnd() * 11)).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}`;
      // customers pay most days; one stops after August
      const n = Math.floor(rnd() * 3);
      for (let k = 0; k < n; k++) {
        const who = pick(m === 8 ? customers : customers.filter((c) => c !== 'GREENFIELD SCHOOLS LTD'));
        const amt = Math.round((6 + rnd() * 44) * 100) * 10;
        rows.push({ date, time: t(), desc: `TRF FROM ${who}/SMALL CHOPS ORDER ${ref(6)}`, who, in: amt, out: 0 });
        if (amt >= 10000) rows.push({ date, time: t(), desc: 'ELECTRONIC MONEY TRANSFER LEVY', who: '', in: 0, out: 50 });
      }
      if (rnd() < 0.25) rows.push({ date, time: t(), desc: `POS SETTLEMENT MONIEPOINT TERMINAL ${ref(8)}`, who: 'POS', in: Math.round(8000 + rnd() * 60000), out: 0 });
      if (d === 2 || d === 16) rows.push({ date, time: t(), desc: `TRF TO MAMA NGOZI RICE AND BEANS/2 BAGS RICE 50KG ${ref(6)}`, who: 'MAMA NGOZI RICE AND BEANS', in: 0, out: 2 * 79_500 });
      if (d === 4 || d === 18) rows.push({ date, time: t(), desc: `TRF TO SUNNY OIL DEPOT/25L VEGETABLE OIL ${ref(6)}`, who: 'SUNNY OIL DEPOT', in: 0, out: 46_000 });
      if (d === 6 || d === 20) rows.push({ date, time: t(), desc: `TRF TO K-GAS REFILL/12.5KG GAS ${ref(6)}`, who: 'K-GAS REFILL', in: 0, out: 15_500 });
      if (d === 9) rows.push({ date, time: t(), desc: `TRF TO PACKRITE PACKAGING/FOOD PACKS ${ref(6)}`, who: 'PACKRITE PACKAGING', in: 0, out: 38_000 + (m - 8) * 1500 });
      if (d === 1) rows.push({ date, time: t(), desc: `TRF TO ALHAJI MUSA PROPERTIES/SHOP RENT ${['AUG', 'SEP', 'OCT'][m - 8]}`, who: 'ALHAJI MUSA PROPERTIES', in: 0, out: 120_000 });
      if (d === 28) for (const s of ['GRACE EZE', 'IBRAHIM YUSUF']) rows.push({ date, time: t(), desc: `TRF TO ${s}/SALARY ${['AUG', 'SEP', 'OCT'][m - 8]}`, who: s, in: 0, out: 45_000 });
      if (d === 5) rows.push({ date, time: t(), desc: 'SMS ALERT CHARGES', who: '', in: 0, out: 520 });
      if (d === 30) rows.push({ date, time: t(), desc: 'ACCOUNT MAINTENANCE FEE', who: '', in: 0, out: 1_075 });
      if (rnd() < 0.12) rows.push({ date, time: t(), desc: `AIRTIME MTN ${ref(10)}`, who: 'MTN', in: 0, out: pick([1000, 2000, 5000]) });
      if (rnd() < 0.08) rows.push({ date, time: t(), desc: `ATM WDL ${pick(['WUSE 2', 'GARKI', 'MAITAMA'])} ABUJA`, who: '', in: 0, out: pick([10000, 20000, 40000]) });
      if (d === 14 || d === 27) rows.push({ date, time: t(), desc: 'TRF TO SELF KUDA SAVINGS', who: 'self', in: 0, out: 50_000 });
      if (d === 21 && m === 9) rows.push({ date, time: t(), desc: 'REVERSAL TRF TO K-GAS REFILL', who: 'K-GAS REFILL', in: 15_500, out: 0 });
      if (rnd() < 0.2) rows.push({ date, time: t(), desc: 'NIP TRANSFER FEE', who: '', in: 0, out: pick([10.75, 26.88, 53.75]) });
    }
  }
  rows.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  let bal = OPENING;
  return rows.map((r) => { bal = Math.round((bal + r.in - r.out) * 100) / 100; return { ...r, balance: bal }; });
}

const L = ledger();
const f2 = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dmy = (iso: string, sep = '-') => { const [y, m, d] = iso.split('-'); return `${d}${sep}${MON[Number(m) - 1]}${sep}${y}`; };
const slash = (iso: string, short = false) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${short ? y.slice(2) : y}`; };
const CLOSING = L.at(-1)!.balance;
const expect = (rows: L[]) => ({ rows: rows.length, in: Math.round(rows.reduce((s, r) => s + r.in, 0) * 100) / 100, out: Math.round(rows.reduce((s, r) => s + r.out, 0) * 100) / 100, opening: OPENING, closing: CLOSING });

async function pdfText(html: string): Promise<string> {
  const b = await launch();
  try {
    const p = await b.newPage();
    await p.setContent(html);
    const pdf = await p.pdf({ format: 'A4', margin: { top: '14mm', bottom: '14mm', left: '10mm', right: '10mm' }, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font-size:8px;width:100%;text-align:center">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>' });
    const r = await extractText(await getDocumentProxy(new Uint8Array(pdf)), { mergePages: false });
    return (r.text as string[]).map((t, i) => `--- page ${i + 1} ---\n${t}`).join('\n'); // as statements.ts stores it
  } finally { await b.close(); }
}
const table = (head: string[], rows: string[][], widths?: number[]) => `<table style="width:100%;border-collapse:collapse;font:9px Arial"><thead><tr>${head.map((h, i) => `<th style="border:1px solid #999;text-align:left;${widths?.[i] ? `width:${widths[i]}px` : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td style="border:1px solid #ccc;vertical-align:top">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

const fixtures: { name: string; text: () => Promise<string> | string; rows: L[] }[] = [
  {
    // GTBank PDF: oldest first, transaction and value dates, separate debit and credit columns, narrow wrapped narration
    name: 'gtbank-pdf', rows: L,
    text: () => pdfText(`<div style="font:11px Arial"><b>Guaranty Trust Bank</b><br>Account Name: CRUMBS AND CO CATERING<br>Account Number: 0123456789<br>Period: ${dmy('2026-08-01')} to ${dmy('2026-10-31')}<br>Opening Balance: ${f2(OPENING)}<br>Closing Balance: ${f2(CLOSING)}</div>`
      + table(['Trans. Date', 'Value Date', 'Narration', 'Debits', 'Credits', 'Balance'], L.map((r) => [dmy(r.date), dmy(r.date), r.desc, r.out ? f2(r.out) : '', r.in ? f2(r.in) : '', f2(r.balance)]), [70, 70, 200, 70, 70, 80])),
  },
  {
    // Opay PDF: newest first, one signed amount column, then the balance, then channel and a long reference
    name: 'opay-pdf', rows: L,
    text: () => pdfText(`<div style="font:11px Arial"><b>OPay</b> Account Statement<br>Account Name: CRUMBS AND CO CATERING<br>Period: ${dmy('2026-08-01', ' ')} - ${dmy('2026-10-31', ' ')}</div>`
      + table(['Trans. Time', 'Value Date', 'Description', 'Debit/Credit(₦)', 'Balance After(₦)', 'Channel', 'Transaction Reference'], [...L].reverse().map((r) => [`${dmy(r.date, ' ')} ${r.time}`, dmy(r.date, ' '), r.desc, `${r.in ? '+' : '-'}${f2(r.in || r.out)}`, f2(r.balance), pick(['Mobile', 'POS', 'USSD']), ref(30)]), [80, 60, 170, 70, 70, 40, 110])),
  },
  {
    // Access Bank PDF: no balances in the header, "Balance B/F" lines and the headings repeated on every page
    name: 'access-pdf', rows: L,
    text: () => {
      const pages: L[][] = []; for (let i = 0; i < L.length; i += 45) pages.push(L.slice(i, i + 45));
      return pdfText(`<div style="font:11px Arial"><b>Access Bank Plc</b><br>CRUMBS AND CO CATERING<br>Statement period ${slash('2026-08-01')} to ${slash('2026-10-31')}</div>` + pages.map((pg, k) => {
        const bf = k === 0 ? OPENING : pages[k - 1].at(-1)!.balance;
        return `<div style="${k ? 'page-break-before:always' : ''}">${table(['Posted Date', 'Value Date', 'Description', 'Debit', 'Credit', 'Balance'], [['', '', 'Balance B/F', '', '', f2(bf)], ...pg.map((r) => [slash(r.date), slash(r.date), r.desc, r.out ? f2(r.out) : '-', r.in ? f2(r.in) : '-', f2(r.balance)])])}</div>`;
      }).join(''));
    },
  },
  {
    // Kuda CSV: newest first, short years with a time, Money In / Money out, To / From and Description columns
    name: 'kuda-csv', rows: L,
    text: () => ['Kuda Microfinance Bank,,,,,,', 'Account Name,CRUMBS AND CO CATERING,,,,,', `Opening Balance,"₦${f2(OPENING)}",,,,,`, `Closing Balance,"₦${f2(CLOSING)}",,,,,`, ',,,,,,',
      'Date/Time,Money In,Money out,Category,To / From,Description,Balance',
      ...[...L].reverse().map((r) => [`${slash(r.date, true)} ${r.time}`, r.in ? `"₦${f2(r.in)}"` : '', r.out ? `"₦${f2(r.out)}"` : '', r.in ? 'inward transfer' : 'outward transfer', r.who === 'self' ? 'CRUMBS AND CO' : r.who, `"${r.desc}"`, `"₦${f2(r.balance)}"`].join(','))].join('\n') + '\n',
  },
  {
    // Moniepoint CSV: ISO dates, Narration and Reference, Debit and Credit with blanks, no header block at all
    name: 'moniepoint-csv', rows: L,
    text: () => ['Date,Narration,Reference,Debit,Credit,Balance', ...L.map((r) => [`${r.date}T${r.time}`, `"${r.desc}"`, ref(20), r.out ? r.out.toFixed(2) : '', r.in ? r.in.toFixed(2) : '', r.balance.toFixed(2)].join(','))].join('\n') + '\n',
  },
  {
    // Zenith CSV: one signed amount and a DR/CR column, day-first numeric dates
    name: 'zenith-csv', rows: L,
    text: () => ['ZENITH BANK PLC', 'ACCOUNT NAME:,CRUMBS AND CO CATERING', '', 'DATE POSTED,DESCRIPTION,AMOUNT,DR/CR,BALANCE',
      ...L.map((r) => [slash(r.date), `"${r.desc}"`, f2(r.in || r.out).replace(/,/g, ''), r.in ? 'CR' : 'DR', f2(r.balance).replace(/,/g, '')].join(','))].join('\n') + '\n',
  },
];

for (const f of fixtures) {
  const text = await f.text();
  writeFileSync(join(OUT, `${f.name}.txt`), text);
  writeFileSync(join(OUT, `${f.name}.expect.json`), JSON.stringify(expect(f.rows), null, 2) + '\n');
  console.log(`${f.name}: ${text.split('\n').length} lines, ${f.rows.length} transactions`);
}
process.exit(0);
