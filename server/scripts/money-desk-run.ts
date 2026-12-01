// Money Desk (or the old Money Report) on one statement: a fixture name from src/statement-fixtures, or a real
// PDF / CSV / screenshot path. Dry with OUTLAY_DRY=1; real with railway run. Outputs go to $OUTLAY_DATA/out-<service>-<name>.
//   node scripts/money-desk-run.ts money-desk <fixture|file> ['{"items":"50kg bag of rice, ₦79,500"}']
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { basename } from 'node:path';
await import('../src/services/index.ts');
const { saveStatement } = await import('../src/statements.ts');
const svc = process.argv[2] ?? 'money-desk', arg = process.argv[3] ?? 'gtbank-pdf';
const file = existsSync(arg) ? arg : `src/statement-fixtures/${arg}.txt`, fx = basename(arg).replace(/\.\w+$/, '');
const st = await saveStatement(readFileSync(file), basename(file), process.env.STATEMENT_PASSWORD);
const extra = process.argv[4] ? JSON.parse(process.argv[4]) : {};
const details: any = { name: 'Crumbs and Co', offer: 'Small chops and party trays', area: 'Wuse 2', city: 'Abuja', statements: [st.id], ...extra };
const { SERVICES } = await import('../src/services/index.ts') as any;
const mod = svc === 'money-report' ? (await import('../src/services/money-report.ts')).moneyReport : (await import('../src/services/money-desk.ts')).moneyDesk;
const job = await mod.run(`A ${svc} for Crumbs and Co`, { details });
const out = `${process.env.OUTLAY_DATA}/out-${svc}-${fx}`;
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/report.md`, job.deliverable ?? '');
for (const f of job.files) writeFileSync(`${out}/${f.name}`, f.content as any);
console.log('\nSTATUS', job.status, job.error ?? '', '| spent $' + job.spentUsd().toFixed(3), '| qa', job.qa?.verdict, job.qa?.notes, '\n→', out, job.files.map((f: any) => f.name).join(', '));
void SERVICES;
process.exit(0);
