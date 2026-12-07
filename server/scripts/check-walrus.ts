// Checks every claim of the Arc + Walrus entry against the live chains, from evidence/arc-walrus-jobs.json.
// No keys, no wallet: it reads Arc testnet (public RPC), Walrus testnet (public aggregator) and Sui testnet
// (public fullnode), and asks the Seal key servers to open a file with a brand-new key, which they must refuse.
//
//   cd server && npx tsx scripts/check-walrus.ts
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { EncryptedObject, SessionKey } from '@mysten/seal';
import * as morse from '@arcadiasystems/morse-sdk';

const ev = JSON.parse(readFileSync(new URL('../../evidence/arc-walrus-jobs.json', import.meta.url), 'utf8'));
const ARC_RPC = 'https://arc-testnet.drpc.org';
const USDC = '0x3600000000000000000000000000000000000000';
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const escrow = String(ev.arcTestnet.escrow).toLowerCase();
const config = morse.morseConfig({ network: 'testnet' });
const sui = new SuiGrpcClient({ network: 'testnet', baseUrl: config.rpcUrl });

let pass = 0, fail = 0;
const ok = (good: boolean, what: string, extra = '') => { good ? pass++ : fail++; console.log(`${good ? 'PASS' : 'FAIL'}  ${what}${extra ? `  (${extra})` : ''}`); };
const topicAddr = (t: string) => '0x' + t.slice(-40).toLowerCase();
const b64urlToStd = (s: string) => s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);

async function arcReceipt(hash: string) {
  const r = await fetch(ARC_RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getTransactionReceipt', params: [hash] }) });
  return (await r.json()).result;
}
async function suiTxOk(digest: string) {
  const t: any = await sui.core.getTransaction({ digest, include: { effects: true } } as any);
  return !!t?.Transaction?.status?.success;
}

for (const j of ev.jobs) {
  console.log(`\n${j.order} · ${j.service} · ${j.jobPage}`);
  const cust = String(j.arc.customer).toLowerCase();

  // 1. Arc testnet: the escrow transactions happened, and 3 USDC moved into the escrow and out of it on acceptance
  for (const [step, hash] of Object.entries<string>(j.arc.txs)) {
    const r = await arcReceipt(hash);
    ok(r?.status === '0x1' && String(r.to).toLowerCase() === escrow, `Arc testnet ${step} succeeded on JobEscrow`, hash.slice(0, 12) + '…');
  }
  const fund = await arcReceipt(j.arc.txs.fundTx);
  const paidIn = (fund?.logs ?? []).find((l: any) => l.address.toLowerCase() === USDC && l.topics[0] === TRANSFER && topicAddr(l.topics[1]) === cust && topicAddr(l.topics[2]) === escrow);
  ok(!!paidIn, 'the customer paid USDC into the escrow', paidIn ? `${Number(BigInt(paidIn.data)) / 1e6} USDC` : 'no USDC transfer found');
  if (j.arc.txs.closeTx) {
    const close = await arcReceipt(j.arc.txs.closeTx);
    const out = (close?.logs ?? []).find((l: any) => l.address.toLowerCase() === USDC && l.topics[0] === TRANSFER && topicAddr(l.topics[1]) === escrow);
    ok(!!out, 'acceptance released the USDC out of the escrow', out ? `${Number(BigInt(out.data)) / 1e6} USDC to ${topicAddr(out.topics[2]).slice(0, 10)}…` : 'no USDC transfer found');
  }

  // 2. Walrus + Sui: every file is stored encrypted, and its Sui record lists who may open it
  let stored = 0, encrypted = 0, records = 0, members = 0, sealTx = 0, grantTx = 0;
  let sample: { f: any; cipher: Uint8Array } | null = null;
  for (const f of j.files) {
    const res = await fetch(`${ev.walrusAggregator}/v1/blobs/${f.blobId}`);
    if (res.ok) stored++;
    const cipher = new Uint8Array(await res.arrayBuffer());
    let parsed = false;
    try { EncryptedObject.parse(cipher); parsed = true; } catch {}
    if (parsed && createHash('sha256').update(cipher).digest('hex') !== f.sha256) encrypted++;
    if (!sample || /\.mp4$/.test(f.name)) sample = sample && /\.mp4$/.test(sample.f.name) ? sample : { f, cipher };
    const o: any = await sui.core.getObject({ objectId: f.fileId, include: { json: true } } as any);
    const json = o?.object?.json;
    if (String(o?.object?.type).endsWith('::recipient_file::RecipientFile') && json?.blob_id === b64urlToStd(f.blobId)) records++;
    const list: string[] = json?.members?.contents ?? [];
    if (list.includes(j.sui.owner) && (j.status !== 'accepted' || list.includes(j.sui.customerKey))) members++;
    if (await suiTxOk(f.tx)) sealTx++;
  }
  for (const g of j.grants) if (await suiTxOk(g.tx)) grantTx++;
  const n = j.files.length;
  ok(stored === n, `all ${n} files are stored on Walrus`, `${stored}/${n}`);
  ok(encrypted === n, 'every stored blob is Seal ciphertext, not the file itself', `${encrypted}/${n}`);
  ok(records === n, 'every file has a Morse RecipientFile on Sui pointing at its blob', `${records}/${n}`);
  ok(members === n, j.status === 'accepted' ? "every file's member list has Syncly and the customer's key" : "every file's member list has Syncly", `${members}/${n}`);
  ok(sealTx === n, 'every sealing transaction succeeded on Sui', `${sealTx}/${n}`);
  ok(grantTx === j.grants.length && (j.status !== 'accepted' || j.grants.length === n), 'access was given on Sui after acceptance, one transaction per file', `${grantTx}/${j.grants.length}`);

  // 3. Seal: a key that is not on the list is refused by the key servers
  if (sample) {
    const stranger = new Ed25519Keypair();
    const sealId = EncryptedObject.parse(sample.cipher).id;
    const sessionKey = await SessionKey.create({ address: stranger.toSuiAddress(), packageId: (config.originalPackageId ?? config.packageId) as string, ttlMin: 10, signer: stranger, suiClient: sui as any });
    const seal = morse.DefaultSealAdapter.fromMorseConfig(config, {}, sui as any);
    let refused = false, why = '';
    try { await seal.decryptUnderRecipientFile(sample.cipher, { sessionKey, sealId: Uint8Array.from(Buffer.from(sealId, 'hex')) as any, fileId: sample.f.fileId }); why = 'it opened'; }
    catch (e: any) { refused = e?.code === 'no-access' || /no.?access|does not have access/i.test(String(e?.message)); why = String(e?.code ?? e?.message ?? e).slice(0, 80); }
    ok(refused, `the Seal key servers refuse a brand-new key for ${sample.f.name}`, why);
  }

  // 4. Morse publication: a public receipt per job, one revision per step
  if (j.receipt) {
    let revs = 0;
    for (const r of j.receipt.revisions) if (await suiTxOk(r.tx)) revs++;
    const pub: any = await sui.core.getObject({ objectId: j.receipt.publicationId } as any).catch(() => null);
    ok(!!pub?.object && revs === j.receipt.revisions.length, `receipt entry #${j.receipt.entryId} in "Syncly jobs": ${j.receipt.revisions.map((r: any) => r.step).join(' → ')}`, `${revs}/${j.receipt.revisions.length} txs`);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
