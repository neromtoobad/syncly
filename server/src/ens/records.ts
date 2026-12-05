// What each agent's ENS name says about it, and the resolver calls that write it.
//
// Two kinds of record, kept apart on purpose:
// - set by the operator (who owns the names): the agent's addresses, its payment preference, its
//   description and web endpoint. These decide where money goes, so the CFO cannot touch them.
// - kept current by the CFO, under Enhanced Access Control setter roles for exactly these keys:
//   `agent-context` (its live work record) and the ENSIP-28 accounts list with each agent's signed
//   consent. scripts/ens-setup.ts grants those roles; sync.ts writes them.
import { encodeFunctionData, parseAbi, type Address, type Hex } from 'viem';
import { ARC } from '../config.ts';
import { PARENT } from './config.ts';
import { coinTypeFor, dnsEncode, paymentPreference } from './encode.ts';
import { SPEND } from '../cfo/spend.ts';

export const RESOLVER_ABI = parseAbi([
  'function multicall(bytes[] calls) returns (bytes[])',
  'function setText(bytes name, string key, string value)',
  'function setData(bytes name, string key, bytes value)',
  'function setAddress(bytes name, uint256 coinType, bytes addressBytes)',
  'function grantSetterRoles(bytes setter, address account) returns (bool)',
  'function hasRootRoles(uint256 roleBitmap, address account) view returns (bool)',
  'function hasRoles(uint256 resource, uint256 roleBitmap, address account) view returns (bool)',
  'function text(bytes32 node, string key) view returns (string)',
  'function data(bytes32 node, string key) view returns (bytes)',
  'function resolve(bytes name, bytes data) view returns (bytes)',
]);

export const PUBLIC_URL = process.env.PUBLIC_URL ?? 'https://hiresyncly.site';
export const BASE = { chainId: 8453, usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as Address };

export const agentName = (role: string) => `${role}.${PARENT}`;

/** One line per role, what the agent does for a customer. */
export const ROLE_INFO: Record<string, string> = {
  cfo: 'The CFO. Prices every job, holds the customer\'s payment in escrow, funds the agents and signs every money decision, inside limits a contract enforces.',
  researcher: 'Researcher. Finds facts, competitors and sources for a brief, paying per search.',
  scout: 'Scout. Finds businesses, listings and social accounts, and pulls their public data.',
  reader: 'Reader. Reads websites, menus, PDFs and photos and turns them into clean notes.',
  writer: 'Writer. Writes the copy: websites, posts, invoices, reports and emails.',
  auditor: 'Auditor. Checks every deliverable against the brief before the customer sees it.',
  analyst: 'Analyst. Runs the numbers: prices, statements, markets and the weekly money report.',
  investigator: 'Investigator. Checks people and payees before money moves: blacklists, changed addresses, duplicates.',
  illustrator: 'Designer. Makes the visuals: website art, flyers, product photos and post images.',
  producer: 'Producer. Makes promo and ad videos from a business\'s own photos.',
  messenger: 'Messenger. Delivers the work and the invoices, and chases what is owed.',
};

/** Services this agent works on, read from what each service actually spends per agent. */
export const servicesOf = (role: string) => Object.entries(SPEND).filter(([, by]) => (by as Record<string, number>)[role]).map(([s]) => s);

export type Record_ = { texts?: Record<string, string>; datas?: Record<string, Hex>; addresses?: Record<string, Address> };

/** Records the operator sets once (and re-sets only when an address changes). */
export function staticRecords(a: { role: string; address: Address }, isParent = false): Record_ {
  const texts: Record<string, string> = isParent
    ? {
        description: 'Syncly: a company staffed by AI agents, with its own treasury. Every agent is a subname of this name.',
        url: PUBLIC_URL,
        'agent-endpoint[web]': `${PUBLIC_URL}/agents`,
      }
    : {
        description: ROLE_INFO[a.role] ?? a.role,
        url: `${PUBLIC_URL}/agent/${a.role}`,
        'agent-endpoint[web]': `${PUBLIC_URL}/agent/${a.role}`,
      };
  return {
    texts,
    addresses: {
      [coinTypeFor(1).toString()]: a.address,
      [coinTypeFor(ARC.chainId).toString()]: a.address,
      [coinTypeFor(BASE.chainId).toString()]: a.address,
    },
    // ENSIP-31: paid in USDC on Arc first, USDC on Base second
    datas: { 'payment-preference': paymentPreference([{ chainId: ARC.chainId, token: ARC.usdc as Address }, { chainId: BASE.chainId, token: BASE.usdc }]) },
  };
}

/** The keys the CFO may write (granted by setup with grantSetterRoles, one key each). */
export const CFO_KEYS = {
  text: ['agent-context'],
  data: (accounts: Address[]) => [`accounts[${ARC.chainId}]`, ...accounts.map((a) => `accounts[${ARC.chainId}][${a.toLowerCase()}]`)],
};

/** Resolver calldata that writes a record set for one name. */
export function recordCalls(name: string, r: Record_): Hex[] {
  const n = dnsEncode(name);
  const out: Hex[] = [];
  for (const [k, v] of Object.entries(r.texts ?? {})) out.push(encodeFunctionData({ abi: RESOLVER_ABI, functionName: 'setText', args: [n, k, v] }));
  for (const [k, v] of Object.entries(r.datas ?? {})) out.push(encodeFunctionData({ abi: RESOLVER_ABI, functionName: 'setData', args: [n, k, v] }));
  for (const [ct, a] of Object.entries(r.addresses ?? {})) out.push(encodeFunctionData({ abi: RESOLVER_ABI, functionName: 'setAddress', args: [n, BigInt(ct), a] }));
  return out;
}
