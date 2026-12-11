// Sealed delivery end to end without the agents: a delivered escrow order with real media is sealed on Walrus,
// the customer's key is refused, the order is accepted, the key is added on Sui, and the customer opens the file
// while a stranger is still refused. Needs the Sui owner key for the network (with SUI + WAL). Usage:
//   OUTLAY_DATA=/tmp/x WALRUS_SEAL=1 SUI_MAINNET_OWNER_KEY=… node scripts/walrus-e2e.ts <video.mp4> [picture.jpg]
//   (SUI_NETWORK=testnet with SUI_OWNER_KEY for testnet)
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, basename } from 'node:path';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { SessionKey } from '@mysten/seal';
import { morseConfig, DefaultSealAdapter, buildRecipientFileSealId, HttpAggregatorReadAdapter } from '@arcadiasystems/morse-sdk';
import { DATA_DIR } from '../src/config.ts';
import { getOrder, saveOrder, type Order } from '../src/orders.ts';
import { sealedCommitment, registerCustomer, receipt, NET, KEY_SERVERS } from '../src/walrus.ts';

const files = process.argv.slice(2);
const id = `ord_wtest_${Date.now().toString(36)}`, run = `${id}-run1`;
const dir = join(DATA_DIR, 'jobs', run);
mkdirSync(dir, { recursive: true });
for (const f of files) copyFileSync(f, join(dir, basename(f).replace(/[^a-z0-9._-]/gi, '-').toLowerCase()));
writeFileSync(join(dir, 'job.json'), JSON.stringify({ id: run, status: 'delivered', steps: [], receipt: [], files: [], qa: { verdict: 'pass', model: 'test' } }));
writeFileSync(join(dir, 'deliverable.md'), '# Test delivery');
const o: Order = {
  id, service: 'ad-campaign', brief: 'test', email: 'test@example.com', createdAt: new Date().toISOString(),
  quote: { service: 'ad-campaign', priceUsd: 3, promo: false, bondUsd: 0.3, bondBps: 1000, estCostUsd: 0.6, pAccept: 0.8, expectedProfitUsd: 1.8, decision: 'quote', deliverHours: 2, reasons: ['Local test order'] } as any, status: 'running', payment: { mode: 'escrow', at: new Date().toISOString() }, runs: [run],
  escrow: { id: '0x01', customer: '0x0000000000000000000000000000000000000001', spec: '{}', specHash: '0x00', fundBy: '', deliverBy: '', state: 'Funded', openTx: '0x00', openBlock: '0' } as any,
  demo: false,
};
saveOrder(o);
const t0 = Date.now(); const lap = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);
const wait = async (ok: () => boolean, what: string, ms = 600_000) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 2000)); } };

o.status = 'delivered'; saveOrder(o); // → sealDelivery
lap('delivered; sealing');
await wait(() => getOrder(id)!.sealed?.state === 'sealed' || getOrder(id)!.sealed?.state === 'failed', 'sealing');
const s = getOrder(id)!.sealed!;
if (s.state === 'failed') throw new Error(s.error);
lap(`sealed ${s.files.length} files; escrow would commit to:\n${sealedCommitment(getOrder(id)!)}`);

const customer = Ed25519Keypair.generate(), stranger = Ed25519Keypair.generate();
await registerCustomer(id, customer.toSuiAddress());
const config = morseConfig({ network: NET, ...(KEY_SERVERS ? { sealKeyServers: KEY_SERVERS as any } : {}) });
const client = new SuiGrpcClient({ network: NET, baseUrl: config.rpcUrl });
lap(`network ${NET}, Seal key servers ${JSON.stringify(config.sealKeyServers)}`);
const f = getOrder(id)!.sealed!.files[0];
const cipher = await HttpAggregatorReadAdapter.fromMorseConfig(config, client).readBlob(f.blobId);
const hex = (h: string) => Uint8Array.from(Buffer.from(h, 'hex'));
async function tryOpen(kp: Ed25519Keypair) {
  const seal = DefaultSealAdapter.fromMorseConfig(config, {}, client);
  const sessionKey = await SessionKey.create({ address: kp.toSuiAddress(), packageId: (config.originalPackageId ?? config.packageId) as string, ttlMin: 10, signer: kp, suiClient: client as any });
  try { const p = await seal.decryptUnderRecipientFile(cipher, { sessionKey, sealId: buildRecipientFileSealId(hex(f.sealIdPrefix), hex(f.sealNonce)), fileId: f.fileId as any }); return createHash('sha256').update(p).digest('hex') === f.sha256 ? 'opened (matches)' : 'opened (MISMATCH)'; }
  catch (e: any) { return `refused (${e.code ?? e.name})`; }
}
lap(`customer before accept: ${await tryOpen(customer)}`);
const a = getOrder(id)!; a.status = 'accepted'; a.decision = { kind: 'accepted', at: new Date().toISOString(), by: 'customer' }; saveOrder(a); // → grantAccess
await wait(() => getOrder(id)!.sealed!.grants.length === getOrder(id)!.sealed!.files.length, 'grants');
lap(`granted: ${getOrder(id)!.sealed!.grants.map((g) => g.tx).join(', ')}`);
lap(`customer after accept: ${await tryOpen(customer)}`);
lap(`stranger after accept: ${await tryOpen(stranger)}`);
await receipt(id, 'accepted');
await wait(() => (getOrder(id)!.sealed!.receipt?.revisions.length ?? 0) >= 2, 'receipt revisions', 180_000).catch((e) => lap(String(e)));
console.log(JSON.stringify(getOrder(id)!.sealed!.receipt, null, 2));
console.log(`order ${id} in ${DATA_DIR}`);
process.exit(0);
