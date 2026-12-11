// Sealed delivery, the browser half (server/src/walrus.ts is the other). The job page makes a Sui key for this order
// and keeps it in this browser only; the server adds its address to the sealed files on Sui once the customer accepts
// on Arc. "Open original" fetches the encrypted file from a Walrus aggregator and asks the Seal key servers for its
// key with a session signed by that Sui key: they check the file's member list on Sui and answer, or refuse.
// The heavy libraries load only when someone opens a file.

export type SealedFile = {
  name: string; run: string; size: number; sha256: string; fileId: string; blobId: string; blobObjectId: string; tx: string;
  sealIdPrefix?: string; sealNonce?: string; at: string;
};
export type Sealed = {
  network: 'mainnet' | 'testnet'; state: 'sealing' | 'sealed' | 'failed'; run?: string; files: SealedFile[]; error?: string; customer?: string;
  grants: { fileId: string; address: string; tx: string; at: string }[];
  revokes: { fileId: string; address: string; tx: string; at: string }[];
  receipt?: { publicationId: string; collection: string; entryId: number; revisions: { step: string; revisionId: number; blobId: string; tx: string; at: string }[] };
  owner?: string; packageId?: string; aggregator: string; explorer: string; walruscan?: string;
  keyServers?: { objectId: string; weight: number }[]; // the Seal key servers the files were sealed to (public ids)
};

/** Morse + Sui for the network the files were sealed on, asking the same Seal key servers. */
async function setup(s: Sealed) {
  const [{ SuiGrpcClient }, morse] = await Promise.all([import('@mysten/sui/grpc'), import('@arcadiasystems/morse-sdk')]);
  const net = s.network ?? 'testnet';
  const config = morse.morseConfig({ network: net, ...(s.keyServers ? { sealKeyServers: s.keyServers as any } : {}) });
  const client = new SuiGrpcClient({ network: net, baseUrl: config.rpcUrl });
  return { config, client, morse };
}

const KEY = (orderId: string) => `syncly:sui:${orderId}`;

/** This order's Sui key in this browser, made on first use. Returns its address. */
export async function suiAddress(orderId: string, create = true): Promise<string | null> {
  const { Ed25519Keypair } = await import('@mysten/sui/keypairs/ed25519');
  let secret: string | null = null;
  try { secret = localStorage.getItem(KEY(orderId)); } catch {}
  if (!secret) {
    if (!create) return null;
    secret = Ed25519Keypair.generate().getSecretKey();
    try { localStorage.setItem(KEY(orderId), secret); } catch {}
  }
  return Ed25519Keypair.fromSecretKey(secret).toSuiAddress();
}

const fromHex = (h: string) => new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)));
const sha256 = async (b: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource))].map((x) => x.toString(16).padStart(2, '0')).join('');

export type OpenResult =
  | { ok: true; url: string; matches: boolean; ms: number }
  | { ok: false; refused: boolean; message: string; ms: number };

/** Fetch the encrypted file from Walrus and try to open it with this browser's key for the order. */
export async function openSealed(orderId: string, f: SealedFile, s: Sealed, onStep?: (what: string) => void): Promise<OpenResult> {
  const t = performance.now();
  const ms = () => Math.round(performance.now() - t);
  try {
    if (!f.sealIdPrefix || !f.sealNonce) return { ok: false, refused: false, message: 'Open this job from the link in your Syncly email to open its files.', ms: ms() };
    const [{ Ed25519Keypair }, { SessionKey }, { config, client, morse }] = await Promise.all([
      import('@mysten/sui/keypairs/ed25519'), import('@mysten/seal'), setup(s),
    ]);
    let secret: string | null = null;
    try { secret = localStorage.getItem(KEY(orderId)); } catch {}
    if (!secret) return { ok: false, refused: false, message: 'This browser has no key for this order. Open it in the browser you first opened it in.', ms: ms() };
    const kp = Ed25519Keypair.fromSecretKey(secret);
    onStep?.('Fetching the encrypted file from Walrus');
    const res = await fetch(`${s.aggregator}/v1/blobs/${f.blobId}`);
    if (!res.ok) throw new Error(`Walrus answered ${res.status}`);
    const cipher = new Uint8Array(await res.arrayBuffer());
    onStep?.('Asking the Seal key servers');
    const sessionKey = await SessionKey.create({ address: kp.toSuiAddress(), packageId: (config.originalPackageId ?? config.packageId) as string, ttlMin: 10, signer: kp, suiClient: client as any });
    const seal = morse.DefaultSealAdapter.fromMorseConfig(config, {}, client as any); // a fresh client: no keys cached from anyone else
    const sealId = morse.buildRecipientFileSealId(fromHex(f.sealIdPrefix), fromHex(f.sealNonce));
    const plain = await seal.decryptUnderRecipientFile(cipher, { sessionKey, sealId, fileId: f.fileId as any });
    const matches = (await sha256(plain)) === f.sha256;
    const type = /\.mp4$/i.test(f.name) ? 'video/mp4' : /\.webm$/i.test(f.name) ? 'video/webm' : /\.png$/i.test(f.name) ? 'image/png' : /\.webp$/i.test(f.name) ? 'image/webp' : 'image/jpeg';
    return { ok: true, url: URL.createObjectURL(new Blob([plain as BlobPart], { type })), matches, ms: ms() };
  } catch (e: any) {
    const refused = e?.code === 'no-access' || /no.?access|does not have access/i.test(String(e?.message));
    return { ok: false, refused, message: refused ? 'The Seal key servers checked the file on Sui and refused: this key is not on its member list.' : String(e?.message ?? e).slice(0, 200), ms: ms() };
  }
}

/** For anyone viewing a job without its key: make a throwaway Sui key in memory and ask the Seal key servers for
 *  the file with it. It is not on the file's member list, so they refuse. Nothing is stored. */
export async function openAsVisitor(f: SealedFile, s: Sealed, onStep?: (what: string) => void): Promise<OpenResult & { address?: string }> {
  const t = performance.now();
  const ms = () => Math.round(performance.now() - t);
  let address: string | undefined;
  try {
    const [{ Ed25519Keypair }, { SessionKey, EncryptedObject }, { config, client, morse }] = await Promise.all([
      import('@mysten/sui/keypairs/ed25519'), import('@mysten/seal'), setup(s),
    ]);
    const kp = new Ed25519Keypair();
    address = kp.toSuiAddress();
    onStep?.('Fetching the encrypted file from Walrus');
    const res = await fetch(`${s.aggregator}/v1/blobs/${f.blobId}`);
    if (!res.ok) throw new Error(`Walrus answered ${res.status}`);
    const cipher = new Uint8Array(await res.arrayBuffer());
    onStep?.('Asking the Seal key servers');
    const sealId = fromHex(EncryptedObject.parse(cipher).id);
    const sessionKey = await SessionKey.create({ address, packageId: (config.originalPackageId ?? config.packageId) as string, ttlMin: 10, signer: kp, suiClient: client as any });
    const seal = morse.DefaultSealAdapter.fromMorseConfig(config, {}, client as any);
    await seal.decryptUnderRecipientFile(cipher, { sessionKey, sealId: sealId as any, fileId: f.fileId as any });
    return { ok: false, refused: false, message: 'Unexpected: the key servers answered a key that is not on the list.', ms: ms(), address };
  } catch (e: any) {
    const refused = e?.code === 'no-access' || /no.?access|does not have access/i.test(String(e?.message));
    return { ok: false, refused, message: refused ? `A new key made just now in this browser (${address?.slice(0, 8)}…${address?.slice(-4)}) is not on the file’s member list on Sui, so the Seal key servers refused it. Only the customer’s key opens this file.` : String(e?.message ?? e).slice(0, 200), ms: ms(), address };
  }
}
