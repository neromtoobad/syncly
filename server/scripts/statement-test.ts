// Runs the statement parser on every fixture in src/statement-fixtures (and on any extra statement text files
// given as arguments) and checks rows, totals and balances against the ledger. No network, no model.
//   node scripts/statement-test.ts [more.txt ...]
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseStatement } from '../src/statement-parse.ts';

const dir = join(import.meta.dirname, '..', 'src', 'statement-fixtures');
const files = [...readdirSync(dir).filter((f) => f.endsWith('.txt')).map((f) => join(dir, f)), ...process.argv.slice(2)];
let bad = 0;
const r2 = (n: number) => Math.round(n * 100) / 100;
for (const file of files) {
  const name = file.split('/').pop()!.replace(/\.txt$/, '');
  const p = parseStatement(readFileSync(file, 'utf8'));
  const exp = existsSync(file.replace(/\.txt$/, '.expect.json')) ? JSON.parse(readFileSync(file.replace(/\.txt$/, '.expect.json'), 'utf8')) : undefined;
  if (!p) { console.log(`✗ ${name}: not read in code (the model would read it)`); if (exp) bad++; continue; }
  const got = { rows: p.rows.length, in: r2(p.rows.reduce((s, r) => s + r.in, 0)), out: r2(p.rows.reduce((s, r) => s + r.out, 0)), opening: p.header.opening, closing: p.header.closing };
  const fails = exp ? Object.entries(exp).filter(([k, v]) => Math.abs(Number((got as any)[k]) - Number(v)) > 0.011 || (got as any)[k] === undefined).map(([k, v]) => `${k} ${(got as any)[k]} ≠ ${v}`) : [];
  const recon = p.header.opening !== undefined && p.header.closing !== undefined ? r2(p.header.opening + got.in - got.out - p.header.closing) : undefined;
  if (recon !== undefined && Math.abs(recon) > 0.011) fails.push(`opening + in − out − closing = ${recon}`);
  if (fails.length) bad++;
  console.log(`${fails.length ? '✗' : '✓'} ${name}: ${p.method}, ${got.rows} rows, in ${got.in}, out ${got.out}, ${p.rows[0]?.date}→${p.rows.at(-1)?.date}, balance checked on ${p.checked} (${p.breaks} breaks)${p.header.bank ? `, ${p.header.bank}` : ''}${p.header.account ? `, "${p.header.account}"` : ''}${fails.length ? `\n    ${fails.join('\n    ')}` : ''}${p.notes.length ? `\n    note: ${p.notes.join('; ')}` : ''}`);
}
console.log(bad ? `\n${bad} failed` : '\nall passed');
process.exit(bad ? 1 : 0);
