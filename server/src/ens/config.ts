// ENS identity for Syncly's agents (built at ETHGlobal Agentic Markets, Dec 2026).
// Every agent is a subname of PARENT on ENSv2, on Ethereum mainnet (ENS_CHAIN=sepolia for testing).
// The addresses below are ENS's own ENSv2 deployments (docs.ens.domains/learn/deployments); ours
// (the resolver and the subregistry) are written to deployments/ens-<chain>.json by scripts/ens-setup.ts.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Address } from 'viem';

export const ENS_CHAIN = (process.env.ENS_CHAIN ?? 'mainnet') as 'sepolia' | 'mainnet';
export const PARENT = process.env.ENS_PARENT ?? 'hiresyncly.eth';

export const ENS_RPC =
  process.env.ENS_RPC ?? (ENS_CHAIN === 'sepolia' ? 'https://ethereum-sepolia-rpc.publicnode.com' : 'https://ethereum-rpc.publicnode.com');

export const ENS_V2 = {
  sepolia: {
    chainId: 11155111,
    ethRegistrar: '0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3',
    ethRegistry: '0xD4eBcbBdF463C9c45784603Db0dDD499BC44A8B4',
    universalResolver: '0x24e1d8e068620b647ca097f961a61055f4f42d72',
    paymentToken: '0x240b0316Df57887DBBE58b586508b19e633a14aa', // ENS's MockUSDC on Sepolia
    explorer: 'https://sepolia.etherscan.io',
    app: 'https://sepolia.app.ens.domains',
  },
  mainnet: {
    chainId: 1,
    ethRegistrar: '0xD6D8369e55c94Ae8AFA714E6cF7AB5bE54D5CC81',
    ethRegistry: '0xf60aba43E1f7F3DAB1186Ff03B561401C9Df85E2',
    universalResolver: '0x06fdd07f007adac667177b46ab2eb9a75132cfd5',
    paymentToken: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    explorer: 'https://etherscan.io',
    app: 'https://app.ens.domains',
  },
}[ENS_CHAIN] as { chainId: number; ethRegistrar: Address; ethRegistry: Address; universalResolver: Address; paymentToken: Address; explorer: string; app: string };

/** What scripts/ens-setup.ts deployed and registered. Absent until setup has run. */
export type EnsDeployment = {
  chain: string;
  parent: string;
  operator: Address; // owns the parent name and is the resolver's root admin
  resolver: Address; // one PermissionedResolver holds the records of the parent and every agent
  subregistry: Address;
  cfo: Address; // granted only the records it keeps current (EAC setter roles), never addresses
  agents: Record<string, { name: string; address: Address }>;
  txs: Record<string, string>;
  at: string;
};

export const DEPLOYMENT_FILE = fileURLToPath(new URL(`../../../deployments/ens-${ENS_CHAIN}.json`, import.meta.url));

export function ensDeployment(): EnsDeployment | undefined {
  if (!existsSync(DEPLOYMENT_FILE)) return undefined;
  return JSON.parse(readFileSync(DEPLOYMENT_FILE, 'utf8'));
}

/** PermissionedResolver role bits (ens-contracts PermissionedResolverLib). */
export const ROLE = {
  SET_ADDRESS: 1n << 0n,
  SET_TEXT: 1n << 4n,
  SET_DATA: 1n << 24n,
} as const;
