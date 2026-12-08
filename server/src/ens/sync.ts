// Keeps every agent's ENS name telling the truth about its work.
//
// Every 6 hours (and soon after start) the CFO rebuilds each agent's `agent-context` record from the
// live books (jobs, deliveries, acceptance, tool payments, cost per job), asks each agent to sign its
// ENSIP-28 consent ("hiresyncly.eth's writer operates my Arc wallet"), compares with what ENS holds,
// and writes only what changed, one transaction per agent from the CFO's key. The CFO holds EAC setter roles
// for exactly these keys, so it cannot change an agent's addresses or payment preference.
import { createPublicClient, createWalletClient, decodeAbiParameters, decodeFunctionResult, encodeFunctionData, getAddress, http, namehash, type Address, type Hex } from 'viem';
import { mainnet, sepolia } from 'viem/chains';
import { ARC, DRY } from '../config.ts';
import { hasSeed, account, ROLES, type Role } from '../wallets.ts';
import { listOrders, readJob } from '../orders.ts';
import { decisions } from '../cfo/log.ts';
import { ENS_CHAIN, ENS_RPC, ENS_V2, PARENT, ensDeployment } from './config.ts';
import { RESOLVER_ABI, ROLE_INFO, PUBLIC_URL, agentName, servicesOf, recordCalls, type Record_ } from './records.ts';
import { accountsList, consentProof, consentTypedData, dnsEncode } from './encode.ts';

const chain = ENS_CHAIN === 'sepolia' ? sepolia : mainnet;
export const ensClient = createPublicClient({ chain, transport: http(ENS_RPC) });

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

export type AgentWork = {
  jobs: number;
  delivered: number;
  accepted: number;
  acceptanceRate: number | null;
  toolPayments: number;
  settledOnArc: number;
  medianCostPerJobUsdc: number;
  vendors: string[];
  servicesDone: string[];
  lastActive: string | null;
};

/** One agent's record of work, from the live orders (demo and dry runs never count). */
export function agentWork(role: string): AgentWork {
  const orders = listOrders().filter((o) => !o.demo && !o.sample && o.payment);
  const perJob: number[] = [];
  const vendors = new Set<string>();
  const services = new Set<string>();
  let jobs = 0, delivered = 0, accepted = 0, payments = 0, settled = 0;
  let last: string | null = null;
  for (const o of orders) {
    let spent = 0, used = false;
    for (const r of o.runs) for (const p of readJob(r)?.receipt ?? []) {
      if (p.dry || p.agent !== role) continue;
      used = true; payments++; spent += p.usd;
      if (p.settledTx) settled++;
      vendors.add(String(p.vendor).split(' ')[0]);
      if (!last || p.at > last) last = p.at;
    }
    if (!used) continue;
    jobs++; perJob.push(spent); services.add(o.service);
    if (['delivered', 'accepted', 'rejected'].includes(o.status)) delivered++;
    if (o.decision?.kind === 'accepted') accepted++;
  }
  return {
    jobs, delivered, accepted,
    acceptanceRate: delivered ? round(accepted / delivered, 3) : null,
    toolPayments: payments, settledOnArc: settled,
    medianCostPerJobUsdc: round(median(perJob)),
    vendors: [...vendors].sort(), servicesDone: [...services].sort(),
    lastActive: last,
  };
}

/** The CFO's own record: decisions it carried out and escalated. */
export function cfoWork() {
  const log = decisions(5000);
  const done = log.filter((d) => d.status === 'done');
  return { decisionsOnChain: done.length, escalatedToOwner: log.filter((d) => d.status === 'escalated').length, lastActive: log[0]?.at ?? null };
}

/** ENSIP-26 `agent-context`: who the agent is, what it does and what it has done. */
export function agentContext(role: string) {
  const base = {
    name: agentName(role),
    company: PARENT,
    role,
    does: ROLE_INFO[role] ?? role,
    services: role === 'cfo' ? ['every job'] : servicesOf(role),
    paidIn: [`USDC on Arc (chain ${ARC.chainId})`, 'USDC on Base (chain 8453)'],
    hire: `${PUBLIC_URL}/agent/${role}`,
    card: `${PUBLIC_URL}/api/agents/${role}`,
    source: `${PUBLIC_URL}/api/traction.md`,
  };
  return role === 'cfo' ? { ...base, work: cfoWork() } : { ...base, work: agentWork(role) };
}

async function readText(name: string, key: string, resolver: Address): Promise<string> {
  try {
    const call = encodeFunctionData({ abi: RESOLVER_ABI, functionName: 'text', args: [namehash(name), key] });
    const raw = await ensClient.readContract({ address: resolver, abi: RESOLVER_ABI, functionName: 'resolve', args: [dnsEncode(name), call] });
    return decodeFunctionResult({ abi: RESOLVER_ABI, functionName: 'text', data: raw as Hex }) as string;
  } catch { return ''; }
}
async function readData(name: string, key: string, resolver: Address): Promise<Hex> {
  try {
    const call = encodeFunctionData({ abi: RESOLVER_ABI, functionName: 'data', args: [namehash(name), key] });
    const raw = await ensClient.readContract({ address: resolver, abi: RESOLVER_ABI, functionName: 'resolve', args: [dnsEncode(name), call] });
    return decodeFunctionResult({ abi: RESOLVER_ABI, functionName: 'data', data: raw as Hex }) as Hex;
  } catch { return '0x'; }
}

const YEAR = 365 * 24 * 3600;
const sameContext = (a: string, b: string) => {
  try { const x = JSON.parse(a), y = JSON.parse(b); delete x.updated; delete y.updated; return JSON.stringify(x) === JSON.stringify(y); } catch { return false; }
};

export type SyncResult = { at: string; changed: string[]; tx?: string; error?: string; skipped?: string };
let lastSync: SyncResult | undefined;
export const ensSyncStatus = () => lastSync;

/** Build every agent's CFO-kept records, diff against ENS, write what changed. */
export async function syncEns(opts: { write?: boolean } = {}): Promise<SyncResult> {
  const dep = ensDeployment();
  const at = new Date().toISOString();
  if (!dep) return (lastSync = { at, changed: [], skipped: 'no ENS deployment yet' });
  const write = opts.write ?? (!DRY && hasSeed());
  const batches: Hex[][] = []; // one transaction per agent: small enough to send on a thin gas balance
  const changed: string[] = [];
  for (const [role, a] of Object.entries(dep.agents)) {
    const name = a.name;
    const rec: Record_ = { texts: {}, datas: {} };
    const ctx = agentContext(role);
    const now = await readText(name, 'agent-context', dep.resolver);
    if (!sameContext(now, JSON.stringify(ctx))) { rec.texts!['agent-context'] = JSON.stringify({ ...ctx, updated: at.slice(0, 16) + 'Z' }); changed.push(`${name} agent-context`); }

    // ENSIP-28: the agent's Arc wallet, with the agent's own signed consent
    const listKey = `accounts[${ARC.chainId}]`;
    const list = accountsList([a.address]);
    if ((await readData(name, listKey, dep.resolver)).toLowerCase() !== list.toLowerCase()) { rec.datas![listKey] = list; changed.push(`${name} ${listKey}`); }
    const proofKey = `accounts[${ARC.chainId}][${a.address.toLowerCase()}]`;
    const proof = await readData(name, proofKey, dep.resolver);
    let fresh = false;
    if (proof && proof !== '0x') {
      try { const [exp] = decodeAbiParameters([{ type: 'uint256' }, { type: 'bytes' }], proof); fresh = Number(exp) > Date.now() / 1000 + 30 * 24 * 3600; } catch { /* re-sign */ }
    }
    if (!fresh && write && role in ROLES) {
      const signer = account(role as Role);
      if (getAddress(signer.address) !== getAddress(a.address)) throw new Error(`${role}: key does not match ${a.address}`);
      const expiresAt = BigInt(Math.floor(Date.now() / 1000) + YEAR);
      const sig = await signer.signTypedData(consentTypedData(ENS_V2.chainId, name, ARC.chainId, a.address, expiresAt));
      rec.datas![proofKey] = consentProof(expiresAt, sig);
      changed.push(`${name} consent`);
    } else if (!fresh) changed.push(`${name} consent (needs the agent's key)`);
    const c = recordCalls(name, rec);
    if (c.length) batches.push(c);
  }
  const total = batches.reduce((n, b) => n + b.length, 0);
  if (!total) return (lastSync = { at, changed });
  if (!write) return (lastSync = { at, changed, skipped: 'read-only here (no keys); would write ' + total + ' records' });
  try {
    // on mainnet, wait out a gas spike rather than pay it: the records are only a few hours stale
    const maxGwei = Number(process.env.ENS_MAX_GWEI ?? 3);
    if (ENS_CHAIN === 'mainnet' && Number(await ensClient.getGasPrice()) / 1e9 > maxGwei) return (lastSync = { at, changed, skipped: `gas above ${maxGwei} gwei, will retry` });
    const cfo = account('cfo');
    const wallet = createWalletClient({ account: cfo, chain, transport: http(ENS_RPC) });
    let hash: Hex | undefined;
    for (const calls of batches) {
      const data = encodeFunctionData({ abi: RESOLVER_ABI, functionName: 'multicall', args: [calls] });
      await ensClient.call({ account: cfo.address, to: dep.resolver, data });
      hash = await wallet.sendTransaction({ to: dep.resolver, data });
      const r = await ensClient.waitForTransactionReceipt({ hash });
      if (r.status !== 'success') throw new Error(`reverted ${hash}`);
    }
    return (lastSync = { at, changed, tx: hash });
  } catch (e) {
    return (lastSync = { at, changed, error: (e as Error).message.slice(0, 300) });
  }
}

export function startEnsSync() {
  if (process.env.ENS_SYNC === 'off' || !ensDeployment()) return;
  const run = () => syncEns().then((r) => console.log(`[ens] ${r.tx ? 'wrote ' + r.changed.length + ' records ' + r.tx : r.skipped ?? r.error ?? 'up to date'}`)).catch((e) => console.log('[ens] sync failed', e.message));
  setTimeout(run, 90_000);
  setInterval(run, 6 * 3600_000);
}
