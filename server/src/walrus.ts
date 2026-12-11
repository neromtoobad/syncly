// Sealed delivery on Walrus. Every original video or picture a paid job delivers is
// encrypted with Seal and stored on Walrus as a Morse recipient file owned by Syncly's Sui key. Nobody can open it,
// the customer included, until the customer accepts the work on Arc: then Syncly adds the customer's own Sui key
// (made in their browser for this order) to the file's members on Sui, and the Seal key servers start answering
// that browser. A rejected job never gets access; access already given is taken back if the job is refunded.
//
// Each job also gets a public receipt in the Morse publication "Syncly jobs": one entry per job, with a new
// revision at each step (delivered, accepted, refunded) naming the Arc escrow transactions, the Walrus blobs and the
// Sui transactions that opened or closed each file. Anyone can read it back from Sui + Walrus without us.
//
// On when WALRUS_SEAL=1 and the Sui owner key is set (SUI_MAINNET_OWNER_KEY on mainnet, SUI_OWNER_KEY on testnet).
// On mainnet the Seal key server is Syncly's own (syncly-seal-production.up.railway.app, Permissioned to Morse's
// package): its Sui object is the default below, or SEAL_KEY_SERVERS='[{"objectId":"0x…","weight":1}]'.
// Built first for the Arc + Walrus Challenge on testnet (branch arc-walrus); this is the mainnet version.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import {
  morseConfig, KeypairAdapter, DefaultSealAdapter, DefaultWalrusWriteAdapter,
  uploadEncryptedRecipientFileFromBytes, addRecipient, removeRecipient,
  createPublication, createCollection, addEntryFromBytes, publishDirect,
} from '@arcadiasystems/morse-sdk';
import { DATA_DIR } from './config.ts';
import { getOrder, locked, readJob, saveOrder, type Order } from './orders.ts';
import { jobDir, PREVIEW, previewable } from './release.ts';

export type SealedFile = {
  name: string; run: string; size: number; sha256: string; // of the original, so the customer can check what opened
  fileId: string; blobId: string; blobObjectId: string; tx: string;
  sealIdPrefix: string; sealNonce: string; // hex; with the member check these locate the key shares (never public)
  at: string;
};
export type SuiNet = 'mainnet' | 'testnet';
export type Sealed = {
  network: SuiNet;
  state: 'sealing' | 'sealed' | 'failed';
  run?: string; // the delivery these files are from (a revision seals again)
  startedAt?: string; // when sealing this delivery began
  files: SealedFile[];
  error?: string;
  customer?: string; // the customer's per-order Sui address, registered by their browser
  grants: { fileId: string; address: string; tx: string; at: string }[];
  revokes: { fileId: string; address: string; tx: string; at: string }[];
  receipt?: { publicationId: string; collection: string; entryId: number; revisions: { step: string; revisionId: number; blobId: string; tx: string; at: string }[] };
};

export const NET: SuiNet = process.env.SUI_NETWORK === 'testnet' ? 'testnet' : 'mainnet';
const OWNER_KEY = NET === 'mainnet' ? process.env.SUI_MAINNET_OWNER_KEY : process.env.SUI_OWNER_KEY;
export const SEAL_ON = process.env.WALRUS_SEAL === '1' && !!OWNER_KEY;
// Walrus epochs: a day on testnet, two weeks on mainnet. Mainnet default 7 ≈ three months of storage.
const EPOCHS = Number(process.env.WALRUS_EPOCHS ?? (NET === 'mainnet' ? 7 : 30));
// Syncly's own Seal key server on mainnet (registered Dec 11 2026, tx 6FNmUPnpXgHf2HamEitRrzU3bozhfKaXLDJreorQ4pmL).
const SYNCLY_KEY_SERVER = '0xa6d74967b58267bf388a5bd86b9357af12d2ea9b1f244c5c0a4aa472dd9a2de6';
export const KEY_SERVERS: { objectId: string; weight: number }[] | undefined = process.env.SEAL_KEY_SERVERS
  ? JSON.parse(process.env.SEAL_KEY_SERVERS)
  : NET === 'mainnet' ? [{ objectId: SYNCLY_KEY_SERVER, weight: 1 }] : undefined; // testnet: Morse's default servers
export const SUI_EXPLORER = `https://suiscan.xyz/${NET}`;
export const WALRUSCAN = `https://walruscan.com/${NET}`;
export const WALRUS_AGGREGATOR = NET === 'mainnet' ? 'https://aggregator.walrus-mainnet.walrus.space' : 'https://aggregator.walrus-testnet.walrus.space';
// Mainnet writes go through Walrus's upload relay (one request instead of one per storage node, which fails often
// from a single server). The relay asks a small tip in SUI per KiB; capped at 0.01 SUI a file. 'off' writes direct.
const RELAY = process.env.WALRUS_UPLOAD_RELAY ?? (NET === 'mainnet' ? 'https://upload-relay.mainnet.walrus.space' : 'off');
// Sealing must never hold a delivery up for long: past this, the CFO submits without naming the sealed files.
const SEAL_PATIENCE_MS = 20 * 60_000;

let ctx: ReturnType<typeof make> | undefined;
function make() {
  const config = morseConfig({ network: NET, ...(KEY_SERVERS ? { sealKeyServers: KEY_SERVERS as any } : {}) });
  const client = new SuiGrpcClient({ network: NET, baseUrl: config.rpcUrl });
  const key = OWNER_KEY!;
  const keypair = Ed25519Keypair.fromSecretKey(key);
  return {
    config, client, keypair,
    adapter: KeypairAdapter.fromSecretKey(key, client),
    seal: DefaultSealAdapter.fromMorseConfig(config, {}, client), // encrypts only: the server never decrypts for anyone
    walrus: DefaultWalrusWriteAdapter.fromConfig({ network: NET, suiClient: client, ...(RELAY !== 'off' ? { uploadRelay: { host: RELAY, sendTip: { max: 10_000_000 } } } : {}) } as any, keypair),
  };
}
const sui = () => (ctx ??= make());
export const ownerAddress = () => (SEAL_ON ? sui().keypair.toSuiAddress() : undefined);
export const packageId = () => (SEAL_ON ? sui().config.originalPackageId ?? sui().config.packageId : undefined);

const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const now = () => new Date().toISOString();
const empty = (): Sealed => ({ network: NET, state: 'sealing', files: [], grants: [], revokes: [] });
const sealedOf = (o: Order): Sealed | undefined => (o as any).sealed;
const errText = (e: any) => String(e?.message ?? e).slice(0, 300);

// One Sui key signs everything, so its transactions go one at a time (object versions and gas would clash).
let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(f: () => Promise<T>): Promise<T> => { const p = queue.then(f, f); queue = p.catch(() => {}); return p; };

/** Change an order's sealed record under the order lock, then save (which tells the job page). */
async function update(id: string, f: (s: Sealed, o: Order) => void) {
  await locked(id, async () => {
    const o = getOrder(id);
    if (!o) return;
    const s = sealedOf(o) ?? empty();
    f(s, o);
    (o as any).sealed = s;
    saveOrder(o);
  });
}

/** The originals of the latest delivery that get sealed: videos and pictures, never the previews. */
function originals(o: Order): { name: string; path: string }[] {
  const dir = jobDir(o);
  if (!dir || !existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => !f.startsWith(PREVIEW) && previewable(f)).sort().map((name) => ({ name, path: join(dir, name) }));
}

const sealing = new Set<string>();
/** Seal the latest delivery's originals (called when a paid job is delivered; a revision seals its new files). */
export function sealDelivery(o: Order) {
  if (!SEAL_ON || o.payment?.mode !== 'escrow') return;
  const run = o.runs[o.runs.length - 1];
  const s = sealedOf(o);
  // a delivery already sealed (or being sealed by this process) is left alone; one cut short by a restart resumes
  if (!run || sealing.has(o.id) || (s?.run === run && s.state === 'sealed')) return;
  if (s?.run === run && s.state === 'failed' && s.startedAt && Date.now() - Date.parse(s.startedAt) > SEAL_PATIENCE_MS) return;
  sealing.add(o.id);
  void (async () => {
    const files = originals(o);
    await update(o.id, (x) => { if (x.run !== run || !x.startedAt) x.startedAt = now(); x.state = 'sealing'; x.run = run; x.files = x.files.filter((f) => f.run === run); x.error = undefined; });
    try {
      for (const f of files) {
        if (sealedOf(getOrder(o.id)!)?.files.some((x) => x.name === f.name && x.run === run)) continue;
        const plaintext = new Uint8Array(readFileSync(f.path));
        const { adapter, config, walrus, seal } = sui();
        const up = await serial(() => uploadEncryptedRecipientFileFromBytes(adapter, config, {
          walrus, seal, plaintext, recipients: [], name: `${o.id}-${f.name}`,
          contentType: /\.mp4$/i.test(f.name) ? 'video/mp4' : /\.webm$/i.test(f.name) ? 'video/webm' : /\.png$/i.test(f.name) ? 'image/png' : /\.webp$/i.test(f.name) ? 'image/webp' : 'image/jpeg',
          upload: { epochs: EPOCHS, deletable: true },
        }));
        const rec: SealedFile = {
          name: f.name, run, size: plaintext.length, sha256: sha(plaintext),
          fileId: up.fileId, blobId: up.blobId, blobObjectId: up.blobObjectId, tx: up.digest,
          sealIdPrefix: hex(up.sealIdPrefix), sealNonce: hex(up.sealNonce), at: now(),
        };
        await update(o.id, (x) => { x.files.push(rec); });
        console.log(`walrus: sealed ${o.id}/${f.name} → file ${up.fileId} blob ${up.blobId}`);
      }
      await update(o.id, (x) => { x.state = 'sealed'; });
      void receipt(o.id, 'delivered');
    } catch (e) {
      console.error(`walrus: sealing ${o.id} failed: ${errText(e)}`);
      await update(o.id, (x) => { x.state = 'failed'; x.error = errText(e); });
    } finally { sealing.delete(o.id); }
  })();
}

/** What the escrow's deliverable hash also commits to: the sealed Walrus blobs of this delivery. Undefined while
 *  they are still being sealed (the CFO waits to submit), '' when there is nothing sealed to name. */
export function sealedCommitment(o: Order): string | undefined {
  if (!SEAL_ON || o.payment?.mode !== 'escrow') return '';
  const s = sealedOf(o), run = o.runs[o.runs.length - 1];
  const late = !!s?.startedAt && s.run === run && Date.now() - Date.parse(s.startedAt) > SEAL_PATIENCE_MS;
  if (!s || s.run !== run || s.state === 'sealing') return originals(o).length && !late ? undefined : '';
  if (s.state === 'failed') return '';
  return s.files.filter((f) => f.run === run).map((f) => `walrus:${f.blobId} sui:${f.fileId} sha256:${f.sha256}`).join('\n');
}

/** Give the customer's Sui key access to every sealed file (once the work is theirs on Arc). */
export async function grantAccess(id: string) {
  if (!SEAL_ON) return;
  const o = getOrder(id);
  const s = o && sealedOf(o);
  if (!o || !s?.customer || o.status !== 'accepted') return;
  const addr = s.customer;
  let gave = false;
  for (const f of s.files.filter((x) => x.run === s.run)) {
    if (s.grants.some((g) => g.fileId === f.fileId && g.address === addr)) continue;
    try {
      const { adapter, config } = sui();
      const r = await serial(() => addRecipient(adapter, config, { fileId: f.fileId as any, recipient: addr as any }));
      await update(id, (x) => { x.grants.push({ fileId: f.fileId, address: addr, tx: r.digest, at: now() }); });
      console.log(`walrus: ${id} opened ${f.name} for ${addr} (tx ${r.digest})`);
      gave = true;
    } catch (e) { console.error(`walrus: grant ${id}/${f.name}: ${errText(e)}`); }
  }
  if (gave) void receipt(id, 'accepted');
}

/** Take access back (a refunded job). Plaintext a browser already opened can't be clawed back; new opens stop. */
export async function revokeAccess(id: string) {
  if (!SEAL_ON) return;
  const o = getOrder(id);
  const s = o && sealedOf(o);
  if (!o || !s) return;
  let took = false;
  for (const g of s.grants) {
    if (s.revokes.some((r) => r.fileId === g.fileId && r.address === g.address)) continue;
    try {
      const { adapter, config } = sui();
      const r = await serial(() => removeRecipient(adapter, config, { fileId: g.fileId as any, recipient: g.address as any }));
      await update(id, (x) => { x.revokes.push({ fileId: g.fileId, address: g.address, tx: r.digest, at: now() }); });
      took = true;
    } catch (e) { console.error(`walrus: revoke ${id}/${g.fileId}: ${errText(e)}`); }
  }
  if (took || o.status === 'rejected' || o.status === 'failed') void receipt(id, o.status === 'rejected' ? 'rejected' : 'refunded');
}

/** The customer's browser registers the Sui address it made for this order. Once only; opens at once if accepted. */
export async function registerCustomer(id: string, address: string) {
  if (!SEAL_ON) throw new Error('Sealed delivery is not on for this site.');
  if (!/^0x[0-9a-f]{64}$/i.test(address)) throw new Error('That is not a Sui address.');
  const o = getOrder(id);
  if (!o || o.payment?.mode !== 'escrow') throw new Error('This job has no sealed files.');
  const s = sealedOf(o);
  if (s?.customer && s.customer.toLowerCase() !== address.toLowerCase()) throw new Error('This order already has a key. Open it in the browser you first opened it in.');
  await update(id, (x) => { x.customer = address.toLowerCase(); });
  void grantAccess(id);
}

// --- the receipts publication -----------------------------------------------------------------------------------
type Pub = { publicationId: string; publisherCapId: string; collection: string; slug: string };
const PUB_FILE = () => join(DATA_DIR, 'walrus-publication.json');
let pubP: Promise<Pub> | undefined;
function publication(): Promise<Pub> {
  return (pubP ??= (async () => {
    if (existsSync(PUB_FILE())) return JSON.parse(readFileSync(PUB_FILE(), 'utf8')) as Pub;
    const { adapter, config } = sui();
    const slug = `syncly-jobs-${Date.now().toString(36)}`;
    const p = await serial(() => createPublication(adapter, config, { name: 'Syncly jobs', slug }));
    await serial(() => createCollection(adapter, config, { publicationId: p.publicationId, publisherCapId: p.publisherCapId, name: 'receipts', storageMode: 'blob' } as any));
    const out: Pub = { publicationId: p.publicationId, publisherCapId: p.publisherCapId, collection: 'receipts', slug };
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(PUB_FILE(), JSON.stringify(out, null, 2));
    console.log(`walrus: created publication ${slug} (${p.publicationId})`);
    return out;
  })().catch((e) => { pubP = undefined; throw e; }));
}

/** The job's receipt as JSON: what was ordered (hashes only), every Arc escrow tx, the sealed files and access txs. */
function receiptBody(o: Order, step: string) {
  const s = sealedOf(o)!;
  const run = readJob(o.runs[o.runs.length - 1]);
  return {
    kind: 'syncly-job-receipt', version: 1, step, at: now(),
    order: o.id, service: o.service, priceUsd: o.quote.priceUsd, status: o.status,
    arc: o.escrow && {
      network: process.env.OUTLAY_ESCROW_NET ?? 'arc', escrowJobId: o.escrow.id, customer: o.escrow.customer,
      specHash: o.escrow.specHash, deliverableHash: o.escrow.deliverableHash,
      txs: { open: o.escrow.openTx, fund: o.escrow.fundTx, submit: o.escrow.submitTx, close: o.escrow.closeTx },
    },
    qa: run?.qa ? { verdict: run.qa.verdict, model: run.qa.model } : undefined,
    sui: { network: NET, owner: ownerAddress(), customer: s.customer },
    files: s.files.filter((f) => f.run === s.run).map((f) => ({ name: f.name, size: f.size, sha256: f.sha256, recipientFile: f.fileId, walrusBlob: f.blobId, sealTx: f.tx })),
    access: { granted: s.grants, revoked: s.revokes },
  };
}

const receiptBusy = new Map<string, Promise<void>>();
/** Add the job's receipt entry, or a new revision of it for this step. Never blocks the job. */
export function receipt(id: string, step: 'delivered' | 'accepted' | 'rejected' | 'refunded'): Promise<void> {
  const prev = receiptBusy.get(id) ?? Promise.resolve();
  const p = prev.then(async () => {
    const o = getOrder(id);
    const s = o && sealedOf(o);
    if (!o || !s || s.receipt?.revisions.some((r) => r.step === step)) return;
    try {
      const pub = await publication();
      const { adapter, config, walrus } = sui();
      const bytes = new TextEncoder().encode(JSON.stringify(receiptBody(o, step), null, 2));
      if (!s.receipt) {
        const e = await serial(() => addEntryFromBytes(adapter, config, {
          walrus, publicationId: pub.publicationId as any, publisherCapId: pub.publisherCapId as any, collectionName: pub.collection,
          name: `job-${o.id}`, bytes, contentType: 'application/json', upload: { epochs: EPOCHS, deletable: true },
        }));
        await update(id, (x) => { x.receipt = { publicationId: pub.publicationId, collection: pub.collection, entryId: e.entryId, revisions: [{ step, revisionId: e.revisionId ?? 0, blobId: (e as any).blobId ?? '', tx: e.digest, at: now() }] }; });
      } else {
        const blob = await serial(() => (walrus as any).uploadBlob(bytes, { epochs: EPOCHS, deletable: true }));
        const r = await serial(() => publishDirect(adapter, config, {
          publicationId: pub.publicationId as any, publisherCapId: pub.publisherCapId as any, collectionName: pub.collection,
          entryId: s.receipt!.entryId, blobId: blob.blobId, blobObjectId: blob.blobObjectId, contentType: 'application/json',
        } as any));
        await update(id, (x) => { x.receipt!.revisions.push({ step, revisionId: r.revisionId, blobId: blob.blobId, tx: r.digest, at: now() }); });
      }
      console.log(`walrus: receipt ${id} → ${step}`);
    } catch (e) { console.error(`walrus: receipt ${id}/${step}: ${errText(e)}`); }
  });
  receiptBusy.set(id, p);
  return p;
}

/** What the job page may show. The seal prefix and nonce go only to the customer's own link and the owner. */
export function sealedView(o: Order, own: boolean) {
  const s = sealedOf(o);
  if (!s) return undefined;
  return {
    ...s,
    files: s.files.filter((f) => f.run === s.run).map((f) => (own ? f : { ...f, sealIdPrefix: undefined, sealNonce: undefined })),
    owner: ownerAddress(), packageId: packageId(), aggregator: WALRUS_AGGREGATOR, explorer: SUI_EXPLORER, walruscan: WALRUSCAN,
    keyServers: KEY_SERVERS, // public Sui object ids: the browser asks the same Seal key servers the files were sealed to
  };
}
