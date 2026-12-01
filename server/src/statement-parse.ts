// Reading a bank statement in code, before any model sees it. Two readers:
//  - CSV exports: the columns are found by their names (date, narration, debit, credit, amount, balance), whatever
//    bank wrote them (GTBank, Access, Zenith, UBA, First Bank, Opay, Moniepoint, Kuda, PalmPay and others).
//  - PDF text (what unpdf pulls out of the bank's PDF): every transaction starts on a line that begins with a date;
//    the lines after it, up to the next date, are the rest of that row. The last amount in a row is the running
//    balance; the transaction amount is the one that equals the change in balance from the row before, and the
//    direction of that change says whether it was money in or out. So no column layout has to be known.
// A result is only used when it holds together (enough rows, and the running balance agrees row by row); otherwise
// the caller falls back to the model reading the text. Exact, no length limit, and no model cost.

export type ParsedRow = { date: string; desc: string; out: number; in: number; balance?: number };
export type ParsedHeader = { bank?: string; account?: string; currency?: string; from?: string; to?: string; opening?: number; closing?: number };
export type Parsed = { method: 'csv' | 'pdf-text'; header: ParsedHeader; rows: ParsedRow[]; breaks: number; checked: number; notes: string[] };

const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n: number) => String(n).padStart(2, '0');
const yr = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
const ok = (y: number, m: number, d: number) => y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31;

// one date at the start of a string, in any of the shapes Nigerian banks and fintechs print
const MONTH_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\.?';
const DATE_RES: { re: RegExp; get: (m: RegExpMatchArray, dmy: boolean) => [number, number, number] }[] = [
  { re: /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/, get: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
  { re: new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?[- /.,]*${MONTH_RE}[- /.,]*(\\d{4}|\\d{2})\\b`, 'i'), get: (m) => [yr(m[3]), MON[m[2].toLowerCase()], Number(m[1])] },
  { re: new RegExp(`^${MONTH_RE}[- /.]*(\\d{1,2})(?:st|nd|rd|th)?,?[- /.]*(\\d{4})\\b`, 'i'), get: (m) => [Number(m[3]), MON[m[1].toLowerCase()], Number(m[2])] },
  { re: /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/, get: (m, dmy) => (dmy ? [yr(m[3]), Number(m[2]), Number(m[1])] : [yr(m[3]), Number(m[1]), Number(m[2])]) },
];

/** The date a string starts with, as YYYY-MM-DD, and how many characters it took. Numeric dates are day-first
 *  (as in Nigeria) unless `dmy` is false. */
export function leadDate(s: string, dmy = true): { iso: string; len: number } | undefined {
  const t = s.trimStart(), lead = s.length - t.length;
  for (const { re, get } of DATE_RES) {
    const m = t.match(re);
    if (!m) continue;
    const [y, mo, d] = get(m, dmy);
    if (ok(y, mo, d)) {
      // a time right after the date (10:22, 10:22:11, 10:22 AM, T10:22:11Z) belongs to it
      const rest = t.slice(m[0].length).match(/^(?:[T\s,]+\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\s*(?:[ap]\.?m\.?)?Z?)?/i)?.[0] ?? '';
      return { iso: `${y}-${pad(mo)}-${pad(d)}`, len: lead + m[0].length + rest.length };
    }
  }
  return undefined;
}

/** Numeric dates: day-first unless some date only makes sense month-first (a "month" over 12). */
function dayFirst(samples: string[]): boolean {
  let dmy = 0, mdy = 0;
  for (const s of samples) {
    const m = s.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
    if (!m) continue;
    if (Number(m[1]) > 12) dmy++;
    if (Number(m[2]) > 12) mdy++;
  }
  return !(mdy > 0 && dmy === 0);
}

// An amount: grouped thousands or 2 decimals (plain digit runs are references, years or account numbers), with a
// sign shown as -, (…), DR or CR; a currency mark before it is allowed.
const AMT = /(?<![\w.,/:])(\(?(?:[-+](?=\S))?(?:₦|NGN|N(?=\d))?\s?[-+]?(?:\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{2})\)?)(?:\s?(DR|CR)\b)?(?![\d,/:]|\.\d)/gi;
export type Amt = { v: number; abs: number; at: number; raw: string };
export function amounts(s: string): Amt[] {
  const out: Amt[] = [];
  for (const m of s.matchAll(AMT)) {
    const raw = m[1];
    const n = parseFloat(raw.replace(/[₦,\s()+]|NGN|N(?=\d)/g, '').replace(/^-+/, ''));
    if (!Number.isFinite(n)) continue;
    const neg = /^\(.*\)$/.test(raw.trim()) || /-/.test(raw) || /^DR$/i.test(m[2] ?? '');
    out.push({ v: neg ? -n : n, abs: n, at: m.index!, raw: m[0] });
  }
  return out;
}
/** A plain number from a cell: "₦85,000.00", "(42,000)", "1,200 DR", "-" (empty). */
export function cellNum(s: string | undefined): number | undefined {
  const t = String(s ?? '').trim();
  if (!t || /^[-–—]+$|^n\/?a$/i.test(t)) return undefined;
  const neg = /^\(.*\)$/.test(t) || /^(?:₦|NGN)?\s?-/i.test(t) || /\bDR\b/i.test(t);
  const n = parseFloat(t.replace(/[₦,\s()+]|NGN|DR|CR/gi, '').replace(/^-+/, ''));
  return Number.isFinite(n) ? (neg ? -n : n) : undefined;
}

const BANKS: [RegExp, string][] = [
  [/guaranty trust|\bgtbank\b|\bgtco\b/i, 'GTBank'], [/access bank/i, 'Access Bank'], [/zenith bank/i, 'Zenith Bank'], [/united bank for africa|\buba\b/i, 'UBA'],
  [/first bank|firstbank/i, 'First Bank'], [/\bopay\b/i, 'Opay'], [/moniepoint/i, 'Moniepoint'], [/\bkuda\b/i, 'Kuda'], [/palmpay/i, 'PalmPay'],
  [/wema bank|\balat\b/i, 'Wema Bank'], [/fidelity bank/i, 'Fidelity Bank'], [/stanbic/i, 'Stanbic IBTC'], [/\bfcmb\b|first city monument/i, 'FCMB'],
  [/sterling bank/i, 'Sterling Bank'], [/union bank/i, 'Union Bank'], [/ecobank/i, 'Ecobank'], [/polaris/i, 'Polaris Bank'], [/keystone/i, 'Keystone Bank'], [/providus/i, 'Providus Bank'],
];

/** What a statement says about itself, from its first lines: bank, account name, period, opening and closing balance. */
export function headerOf(text: string): ParsedHeader {
  const head = text.split('\n').slice(0, 60).join('\n'), all = text;
  const h: ParsedHeader = {};
  h.bank = BANKS.find(([re]) => re.test(head))?.[1];
  const acct = head.match(/account\s*name\s*[:\-]?\s*([A-Z][A-Za-z0-9&.,'\- ]{2,60}?)\s*(?:\n|$|account\b|\s{2,}|currency\b|period\b)/i)?.[1]?.trim();
  if (acct && !/\d{6,}/.test(acct)) h.account = acct;
  h.currency = /\b(USD|GBP|EUR)\b\s*(?:account|statement)/i.exec(head)?.[1]?.toUpperCase() ?? 'NGN';
  const bal = (re: RegExp, src: string) => { const m = src.match(re); if (!m) return undefined; const a = amounts(m[1]); return a.length ? a[0].v : cellNum(m[1]); };
  h.opening = bal(/(?:opening\s*balance|balance\s*(?:b\/f|brought\s*forward)|beginning\s*balance|start(?:ing)?\s*balance)\s*[:\-]?\s*([^\n]{0,40})/i, head);
  h.closing = bal(/(?:closing\s*balance|balance\s*(?:c\/f|carried\s*forward)|ending\s*balance|available\s*balance)\s*[:\-]?\s*([^\n]{0,40})/i, head) ?? bal(/(?:closing\s*balance|balance\s*(?:c\/f|carried\s*forward))\s*[:\-]?\s*([^\n]{0,40})/i, all);
  const dmy = dayFirst(head.match(/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/g) ?? []);
  const per = head.match(/(?:period|from|statement\s*(?:period|date))\s*[:\-]?\s*(.{6,30}?)\s*(?:to|-|–|through|till)\s*(.{6,30}?)(?:\n|$|\s{2,})/i);
  if (per) { const a = leadDate(per[1], dmy), b = leadDate(per[2], dmy); if (a && b && a.iso <= b.iso) { h.from = a.iso; h.to = b.iso; } }
  return h;
}

// lines that are never part of a transaction row: page markers, the column headings repeated on each page, totals
const PAGE = /^---\s*page\s*\d+\s*---$|^page\s*\d+\s*(?:of\s*\d+)?$|^\d+\s*(?:of|\/)\s*\d+$/i;
const HEADING_WORDS = /\b(date|narration|description|details|remarks|debits?|credits?|balance|withdrawals?|deposits?|reference|money in|money out|value date|channel)\b/gi;
const TOTALS = /\b(opening|closing)\s*balance\b|balance\s*(?:b\/f|c\/f|brought|carried)|\btotal\s*(?:debits?|credits?|withdrawals?|deposits?|money|inflow|outflow)?\b|\bsummary\b|end of statement/i;
const isHeading = (l: string) => (l.match(HEADING_WORDS) ?? []).length >= 3 && amounts(l).length === 0;

/** Clean a narration: drop the dates and amounts we already took, long digit runs (account and card numbers), and spaces. */
const tidy = (s: string) => s.replace(/\b\d{10,}\b/g, '****').replace(/\s+/g, ' ').replace(/^[\s|,;:-]+|[\s|,;:-]+$/g, '').slice(0, 160);

const IN_WORDS = /\b(cr|credit|from|received|receive|deposit|inflow|reversal|refund|settlement|lodg(e)?ment|interest paid|incoming)\b/i;

/** Read the text of a PDF statement. Undefined when it doesn't look like one we can read in code. */
export function parsePdfText(text: string): Parsed | undefined {
  const lines = text.split('\n').map((l) => l.replace(/ /g, ' ').trim()).filter(Boolean);
  const dmy = dayFirst(lines.map((l) => l.slice(0, 12)));
  const header = headerOf(text);
  type Block = { date: string; parts: string[] };
  const blocks: Block[] = [];
  let cur: Block | undefined;
  for (const l of lines) {
    if (PAGE.test(l) || isHeading(l)) { cur = undefined; continue; }
    if (TOTALS.test(l) && !leadDate(l, dmy)) { cur = undefined; continue; }
    const d = leadDate(l, dmy);
    if (d) {
      // a second date right after the first (value date) is dropped too
      let rest = l.slice(d.len).trim();
      const d2 = leadDate(rest, dmy);
      if (d2) rest = rest.slice(d2.len).trim();
      cur = { date: d.iso, parts: [rest] };
      blocks.push(cur);
    } else if (cur) cur.parts.push(l);
  }
  // a "row" with no amount at all is a wrapped narration that happened to start with a date: join it to the row above
  const rows0: { date: string; text: string; amts: Amt[] }[] = [];
  for (const b of blocks) {
    const t = b.parts.join(' ');
    const a = amounts(t);
    if (!a.length && rows0.length) { rows0.at(-1)!.text += ` ${b.date} ${t}`; continue; }
    if (a.length) rows0.push({ date: b.date, text: t, amts: a });
  }
  if (rows0.length < 3) return undefined;

  // newest first? turn it round, so each row's balance follows from the one before
  const asc = rows0[0].date <= rows0.at(-1)!.date;
  const rows1 = asc ? rows0 : [...rows0].reverse();
  const hasBalance = rows1.filter((r) => r.amts.length >= 2).length >= rows1.length * 0.9;
  if (!hasBalance) return undefined; // without a running balance the direction of each amount isn't safe to guess

  const out: ParsedRow[] = [];
  let prev: number | undefined = header.opening, breaks = 0, checked = 0;
  const notes: string[] = [];
  for (const r of rows1) {
    // the balance is the last amount in the row; on some statements a reference or channel follows it, but those are not amounts
    const bal = r.amts.at(-1)!;
    const cands = r.amts.slice(0, -1).filter((a) => a.abs > 0);
    let amt: number | undefined, isIn: boolean | undefined;
    if (prev !== undefined) {
      const delta = Math.round((bal.v - prev) * 100) / 100;
      const hit = cands.find((a) => Math.abs(a.abs - Math.abs(delta)) < 0.011);
      checked++;
      if (hit && delta !== 0) { amt = hit.abs; isIn = delta > 0; }
      else { breaks++; amt = cands.at(-1)?.abs; isIn = cands.at(-1) ? (cands.at(-1)!.v < 0 ? false : IN_WORDS.test(r.text)) : undefined; }
    } else {
      // first row with no opening balance: a signed amount says it, else the narration
      const a = cands.at(-1);
      amt = a?.abs;
      isIn = a ? (a.v < 0 ? false : IN_WORDS.test(r.text) && !/\b(dr|debit|to|pos|atm|charge|fee|levy|withdraw)\b/i.test(r.text)) : undefined;
      if (a) notes.push(`the first row's direction (${isIn ? 'in' : 'out'}) was read from its narration; there was no opening balance to check it against`);
      if (a && header.opening === undefined) header.opening = Math.round((bal.v - (isIn ? a.abs : -a.abs)) * 100) / 100;
    }
    prev = bal.v;
    if (amt === undefined || isIn === undefined) continue;
    // the narration: the row's text without the amounts
    let desc = r.text;
    for (const a of [...r.amts].sort((x, y) => y.at - x.at)) desc = desc.slice(0, a.at) + ' ' + desc.slice(a.at + a.raw.length);
    out.push({ date: r.date, desc: tidy(desc.replace(/\s[-–—]{1,2}(?=\s|$)/g, ' ')), out: isIn ? 0 : amt, in: isIn ? amt : 0, balance: bal.v });
  }
  if (header.closing === undefined) header.closing = out.at(-1)?.balance;
  return { method: 'pdf-text', header, rows: out, breaks, checked, notes };
}

/** Split one CSV line (quotes, doubled quotes; comma, semicolon or tab). */
function splitCsv(line: string, sep: string): string[] {
  const out: string[] = [];
  let cell = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === sep) { out.push(cell); cell = ''; }
    else cell += c;
  }
  out.push(cell);
  return out.map((x) => x.trim());
}

type Cols = { date: number; desc: number[]; debit?: number; credit?: number; amount?: number; kind?: number; balance?: number };
const H = {
  date: /^(trans(?:action)?\.?\s*(?:date|time)|date(?:\s*\/\s*time)?|posted\s*date|post(?:ing)?\s*date|txn\s*date|tran\s*date|date\s*posted|trans\.?\s*time|created(?:\s*at)?)$/i,
  value: /^value\s*date$/i,
  desc: /^(narration|description|details|transaction\s*details|remarks?|particulars|memo|narrative|to\s*\/\s*from|beneficiary|counterparty)$/i,
  debit: /^(debits?|debit\s*amount|withdrawals?|money\s*out|paid\s*out|outflow|dr|amount\s*out|debit\s*\(.*\))$/i,
  credit: /^(credits?|credit\s*amount|deposits?|lodgements?|money\s*in|paid\s*in|inflow|cr|amount\s*in|credit\s*\(.*\))$/i,
  amount: /^(amount|transaction\s*amount|amount\s*\(.*\))$/i,
  kind: /^(type|dr\s*\/\s*cr|cr\s*\/\s*dr|debit\s*\/\s*credit|transaction\s*type|direction)$/i,
  balance: /^(balance|running\s*balance|balance\s*after(?:\s*\(.*\))?|available\s*balance|closing\s*balance|ledger\s*balance|balance\s*\(.*\))$/i,
};
const norm = (h: string) => h.replace(/\((?:ngn|₦|naira)\)/gi, '').replace(/₦/g, '').replace(/\s+/g, ' ').replace(/^"|"$/g, '').trim();

function findCols(cells: string[]): Cols | undefined {
  const c = cells.map(norm);
  let date = c.findIndex((x) => H.date.test(x));
  if (date < 0) date = c.findIndex((x) => H.value.test(x));
  const desc = c.map((x, i) => (H.desc.test(x) ? i : -1)).filter((i) => i >= 0);
  const debit = c.findIndex((x) => H.debit.test(x)), credit = c.findIndex((x) => H.credit.test(x));
  const amount = c.findIndex((x) => H.amount.test(x)), kind = c.findIndex((x) => H.kind.test(x)), balance = c.findIndex((x) => H.balance.test(x));
  if (date < 0 || !desc.length) return undefined;
  if (debit >= 0 && credit >= 0) return { date, desc, debit, credit, balance: balance >= 0 ? balance : undefined };
  if (amount >= 0) return { date, desc, amount, kind: kind >= 0 ? kind : undefined, balance: balance >= 0 ? balance : undefined };
  return undefined;
}

/** Read a CSV export. Undefined when no table with a date, a narration and amounts is found. */
export function parseCsv(text: string): Parsed | undefined {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const sep = [',', ';', '\t'].map((s) => [s, lines.slice(0, 40).reduce((n, l) => n + l.split(s).length - 1, 0)] as const).sort((a, b) => b[1] - a[1])[0][0];
  let hi = -1, cols: Cols | undefined;
  for (let i = 0; i < Math.min(lines.length, 60) && !cols; i++) { const c = findCols(splitCsv(lines[i], sep)); if (c) { hi = i; cols = c; } }
  if (!cols) return undefined;
  const header = headerOf(lines.slice(0, hi).map((l) => splitCsv(l, sep).filter(Boolean).join(': ')).join('\n'));
  const body = lines.slice(hi + 1).map((l) => splitCsv(l, sep)).filter((c) => c.some(Boolean));
  const dmy = dayFirst(body.map((c) => c[cols!.date] ?? ''));
  const rows: ParsedRow[] = [];
  const notes: string[] = [];
  let skipped = 0;
  for (const c of body) {
    const d = leadDate(c[cols.date] ?? '', dmy);
    if (!d) { if (c.join(' ').match(TOTALS)) continue; skipped++; continue; }
    let inn = 0, out = 0;
    if (cols.debit !== undefined && cols.credit !== undefined) {
      out = Math.abs(cellNum(c[cols.debit]) ?? 0); inn = Math.abs(cellNum(c[cols.credit]) ?? 0);
    } else {
      const a = cellNum(c[cols.amount!]);
      if (a === undefined) { skipped++; continue; }
      const k = cols.kind !== undefined ? (c[cols.kind] ?? '').toLowerCase() : '';
      const isIn = k ? /^(cr|credit|c|in|inflow|deposit|received)/.test(k) : a > 0;
      if (isIn) inn = Math.abs(a); else out = Math.abs(a);
    }
    if (!(inn > 0) && !(out > 0)) continue;
    const desc = tidy(cols.desc.map((i) => c[i] ?? '').filter(Boolean).join(' · '));
    rows.push({ date: d.iso, desc, in: inn, out, balance: cols.balance !== undefined ? cellNum(c[cols.balance]) : undefined });
  }
  if (rows.length < 3) return undefined;
  if (skipped) notes.push(`${skipped} line${skipped === 1 ? '' : 's'} in the table had no readable date and were left out`);
  // check the running balance in date order (a newest-first export is turned round first)
  const asc = rows[0].date <= rows.at(-1)!.date ? rows : [...rows].reverse();
  let breaks = 0, checked = 0;
  for (let i = 1; i < asc.length; i++) {
    const a = asc[i - 1].balance, b = asc[i].balance;
    if (a === undefined || b === undefined) continue;
    checked++;
    if (Math.abs(a + asc[i].in - asc[i].out - b) > 1) breaks++;
  }
  if (header.opening === undefined && asc[0].balance !== undefined) header.opening = Math.round((asc[0].balance - asc[0].in + asc[0].out) * 100) / 100;
  if (header.closing === undefined) header.closing = asc.at(-1)!.balance;
  return { method: 'csv', header, rows: asc, breaks, checked, notes };
}

/** Try both readers. A result is trusted when it has rows and the running balance agrees on at least 98% of them
 *  (or, for a CSV with no balance column, the columns themselves say in and out). */
export function parseStatement(text: string): Parsed | undefined {
  const looksPdf = /^--- page 1 ---/m.test(text);
  const tries = looksPdf ? [parsePdfText(text)] : [parseCsv(text), parsePdfText(text)];
  for (const p of tries) {
    if (!p || p.rows.length < 3) continue;
    if (p.checked >= 3 && p.breaks > Math.max(1, p.checked * 0.02)) continue;
    if (p.method === 'pdf-text' && p.checked < Math.min(3, p.rows.length - 1)) continue;
    return p;
  }
  return undefined;
}
