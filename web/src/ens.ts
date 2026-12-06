// Reads an agent's identity straight from ENS, in the browser, through ENS's UniversalResolverV2.
// Nothing here trusts Syncly's server: the page shows what ENS returns, and checks each agent's
// ENSIP-28 consent signature itself.
import { createPublicClient, decodeAbiParameters, decodeFunctionResult, encodeFunctionData, getAddress, http, namehash, parseAbi, verifyTypedData, type Address, type Hex } from 'viem';
import { sepolia, mainnet } from 'viem/chains';

export type EnsCfg = { chain: 'sepolia' | 'mainnet'; chainId: number; universalResolver: Address; parent: string };

/** ENS's own ENSv2 UniversalResolver on each chain, and our parent name: pinned here, so the page never
 *  takes a resolver address from Syncly's server. The server only says which chain the names are on. */
const PINNED: Record<EnsCfg['chain'], Omit<EnsCfg, 'chain' | 'parent'>> = {
  mainnet: { chainId: 1, universalResolver: '0x06fdd07f007adac667177b46ab2eb9a75132cfd5' },
  sepolia: { chainId: 11155111, universalResolver: '0x24e1d8e068620b647ca097f961a61055f4f42d72' },
};
export const ENS_PARENT = 'hiresyncly.eth';
export const ensCfgFor = (chain: string | undefined): EnsCfg | null =>
  chain === 'mainnet' || chain === 'sepolia' ? { chain, ...PINNED[chain], parent: ENS_PARENT } : null;

const UR = parseAbi(['function resolveWithGateways(bytes name, bytes data, string[] gateways) view returns (bytes, address)']);
const RES = parseAbi([
  'function text(bytes32 node, string key) view returns (string)',
  'function data(bytes32 node, string key) view returns (bytes)',
  'function addr(bytes32 node, uint256 coinType) view returns (bytes)',
]);

const ARC_CHAIN = 5042;
const coinTypeFor = (chainId: number) => (chainId === 1 ? 60n : BigInt((0x80000000 | chainId) >>> 0));

export function dnsEncode(name: string): Hex {
  const out: number[] = [];
  for (const p of name.split('.').filter(Boolean)) { const b = new TextEncoder().encode(p); out.push(b.length, ...b); }
  out.push(0);
  return ('0x' + out.map((x) => x.toString(16).padStart(2, '0')).join('')) as Hex;
}

const clients = new Map<string, ReturnType<typeof createPublicClient>>();
const client = (c: EnsCfg) => {
  if (!clients.has(c.chain)) clients.set(c.chain, createPublicClient({ chain: c.chain === 'sepolia' ? sepolia : mainnet, transport: http(c.chain === 'sepolia' ? 'https://ethereum-sepolia-rpc.publicnode.com' : 'https://ethereum-rpc.publicnode.com') }));
  return clients.get(c.chain)!;
};

async function resolveCall<F extends 'text' | 'data' | 'addr'>(c: EnsCfg, name: string, fn: F, args: readonly unknown[]): Promise<{ value: any; resolver: Address } | null> {
  try {
    const call = encodeFunctionData({ abi: RES, functionName: fn, args: [namehash(name), ...args] } as any);
    const [raw, resolver] = (await client(c).readContract({ address: c.universalResolver, abi: UR, functionName: 'resolveWithGateways', args: [dnsEncode(name), call, ['x-batch-gateway:true']] })) as [Hex, Address];
    return { value: decodeFunctionResult({ abi: RES, functionName: fn, data: raw } as any), resolver };
  } catch { return null; }
}

/** ERC-7930 v1 entries concatenated (ENSIP-31). */
export function decodePaymentPreference(hex: Hex): { chainId: number; token: Address | null }[] {
  const b = hex.slice(2);
  const out: { chainId: number; token: Address | null }[] = [];
  let i = 0;
  const take = (n: number) => { const s = b.slice(i, i + n * 2); i += n * 2; return s; };
  try {
    while (i < b.length) {
      if (take(2) !== '0001') return [];
      take(2); // chain type (eip155)
      const refLen = parseInt(take(1), 16);
      const chainId = refLen ? parseInt(take(refLen), 16) : 0;
      const addrLen = parseInt(take(1), 16);
      const a = addrLen ? getAddress('0x' + take(addrLen)) : null;
      out.push({ chainId, token: a });
    }
  } catch { return []; }
  return out;
}

/** Where a name asks to be paid (ENSIP-31 `payment-preference`), read from ENS in the browser.
 *  `[]` when the record is missing; null when ENS could not be read. */
export async function readPaymentPreference(c: EnsCfg, name: string): Promise<{ chainId: number; token: Address | null }[] | null> {
  const r = await resolveCall(c, name, 'data', ['payment-preference']);
  if (!r) return null;
  return r.value && r.value !== '0x' ? decodePaymentPreference(r.value as Hex) : [];
}

export type AgentIdentity = {
  name: string;
  resolver: Address | null;
  address: Address | null;
  arcAddress: Address | null;
  description: string;
  endpoint: string;
  context: any | null;
  contextRaw: string;
  payment: { chainId: number; token: Address | null }[];
  account: { address: Address; verified: boolean; expiresAt: number } | null;
};

const asAddr = (b: Hex | undefined | null) => (b && b.length === 42 ? getAddress(b) : null);

/** Everything ENS says about one agent name, with its ENSIP-28 consent checked here. */
export async function readAgent(c: EnsCfg, name: string): Promise<AgentIdentity> {
  const [eth, arc, desc, ep, ctx, pay, list] = await Promise.all([
    resolveCall(c, name, 'addr', [60n]),
    resolveCall(c, name, 'addr', [coinTypeFor(ARC_CHAIN)]),
    resolveCall(c, name, 'text', ['description']),
    resolveCall(c, name, 'text', ['agent-endpoint[web]']),
    resolveCall(c, name, 'text', ['agent-context']),
    resolveCall(c, name, 'data', ['payment-preference']),
    resolveCall(c, name, 'data', [`accounts[${ARC_CHAIN}]`]),
  ]);
  let context: any = null;
  try { context = ctx?.value ? JSON.parse(ctx.value) : null; } catch { /* not JSON */ }
  let account: AgentIdentity['account'] = null;
  const listed = (list?.value as Hex | undefined) ?? '0x';
  if (listed.length >= 66) {
    const a = getAddress(('0x' + listed.slice(26, 66)) as Hex);
    const proof = await resolveCall(c, name, 'data', [`accounts[${ARC_CHAIN}][${a.toLowerCase()}]`]);
    let verified = false, expiresAt = 0;
    if (proof?.value && proof.value !== '0x') {
      try {
        const [exp, sig] = decodeAbiParameters([{ type: 'uint256' }, { type: 'bytes' }], proof.value as Hex);
        expiresAt = Number(exp);
        verified = expiresAt > Date.now() / 1000 && (await verifyTypedData({
          address: a,
          domain: { name: 'ENS Name Owned Accounts', version: '1', chainId: c.chainId },
          types: { Consent: [{ name: 'node', type: 'bytes32' }, { name: 'accountChainId', type: 'uint256' }, { name: 'account', type: 'address' }, { name: 'expiresAt', type: 'uint256' }] },
          primaryType: 'Consent',
          message: { node: namehash(name), accountChainId: BigInt(ARC_CHAIN), account: a, expiresAt: exp },
          signature: sig,
        }));
      } catch { /* unverified */ }
    }
    account = { address: a, verified, expiresAt };
  }
  return {
    name,
    resolver: eth?.resolver ?? desc?.resolver ?? null,
    address: asAddr(eth?.value as Hex),
    arcAddress: asAddr(arc?.value as Hex),
    description: (desc?.value as string) ?? '',
    endpoint: (ep?.value as string) ?? '',
    context,
    contextRaw: (ctx?.value as string) ?? '',
    payment: pay?.value ? decodePaymentPreference(pay.value as Hex) : [],
    account,
  };
}

export const CHAIN_NAME: Record<number, string> = { 1: 'Ethereum', 5042: 'Arc', 8453: 'Base', 11155111: 'Sepolia', 130: 'Unichain' };
