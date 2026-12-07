// A delivered, sealed order for trying the job page's "Sealed on Walrus" card locally (no agents, no escrow).
//   create <file…>  → seals the files and prints the job link (with the customer's key)
//   accept <id>     → marks it accepted, which adds the customer's registered Sui key on Sui
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join, basename } from 'node:path';
import { DATA_DIR } from '../src/config.ts';
import { getOrder, saveOrder, type Order } from '../src/orders.ts';

const [cmd, ...args] = process.argv.slice(2);
const wait = async (ok: () => boolean) => { while (!ok()) await new Promise((r) => setTimeout(r, 2000)); };
if (cmd === 'create') {
  const id = `ord_demo_${Date.now().toString(36)}`, run = `${id}-run1`, dir = join(DATA_DIR, 'jobs', run);
  mkdirSync(dir, { recursive: true });
  const names = args.map((f) => { const n = basename(f).replace(/[^a-z0-9._-]/gi, '-').toLowerCase(); copyFileSync(f, join(dir, n)); return n; });
  writeFileSync(join(dir, 'job.json'), JSON.stringify({ id: run, service: 'ad-campaign', status: 'delivered', steps: [], receipt: [], files: names, qa: { verdict: 'pass', model: 'test' } }));
  writeFileSync(join(dir, 'deliverable.md'), '# Your ad campaign\n\nThe promo video is below. Accept to open the full-quality original.');
  const key = randomBytes(16).toString('hex');
  const o: Order = { id, service: 'ad-campaign', brief: 'Local test of sealed delivery', email: 'test@example.com', customerKey: key, createdAt: new Date().toISOString(),
    quote: { service: 'ad-campaign', priceUsd: 3, promo: false, bondUsd: 0.3, bondBps: 1000, estCostUsd: 0.6, pAccept: 0.8, expectedProfitUsd: 1.8, decision: 'quote', deliverHours: 2, reasons: ['Local test order'] } as any, status: 'running', payment: { mode: 'escrow', at: new Date().toISOString() }, runs: [run], demo: false };
  saveOrder(o); o.status = 'delivered'; o.deliveredAt = new Date().toISOString(); saveOrder(o);
  await wait(() => ['sealed', 'failed'].includes(getOrder(id)!.sealed?.state ?? ''));
  console.log(getOrder(id)!.sealed!.state, `/job/${id}?k=${key}`);
} else if (cmd === 'accept') {
  const o = getOrder(args[0])!; o.status = 'accepted'; o.decision = { kind: 'accepted', at: new Date().toISOString(), by: 'customer' }; saveOrder(o);
  await wait(() => !getOrder(o.id)!.sealed!.customer || getOrder(o.id)!.sealed!.grants.length >= getOrder(o.id)!.sealed!.files.length);
  console.log('granted', getOrder(o.id)!.sealed!.grants.map((g) => g.tx));
}
process.exit(0);
