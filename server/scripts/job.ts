// node scripts/job.ts <service> "brief"
// OUTLAY_DRY=1 node scripts/job.ts <service> "..."   (no payments, fixture data)
// JOB_DETAILS='{"name":"…","offer":"…","city":"…"}' node scripts/job.ts <service>   (the order form's details; the brief is built from them)
import { SERVICES } from '../src/services/index.ts';
import { DRY } from '../src/config.ts';
import { cleanDetails, detailsBrief } from '../src/details.ts';

const [id, ...args] = process.argv.slice(2);
const svc = SERVICES[id as keyof typeof SERVICES];
const details = process.env.JOB_DETAILS ? cleanDetails(JSON.parse(process.env.JOB_DETAILS), id) : undefined;
const words = args.length ? args : details ? [detailsBrief(details, id)] : [];
if (!svc || !words.length) {
  console.log(`usage: node scripts/job.ts <${Object.keys(SERVICES).join('|')}> "brief"`);
  process.exit(1);
}
console.log(`\n${svc.name}${DRY ? ' (DRY RUN: no money moves)' : ''}\nbrief: ${words.join(' ')}\n`);
const job = await svc.run(words.join(' '), details ? { details } : {});
console.log(`\n${job.status.toUpperCase()} ${job.id}  tools ${job.receipt.length} calls, ${job.spentUsd().toFixed(4)} USDC  price ${svc.priceUsd} USDC  margin ${(svc.priceUsd - job.spentUsd()).toFixed(2)}`);
console.log(`QA (${job.qa?.model ?? '-'}): ${job.qa?.verdict ?? '-'} ${job.qa?.notes ? '· ' + job.qa.notes : ''}`);
if (job.error) console.log(`error: ${job.error}`);
console.log(`saved → ${job.dir()}`);
