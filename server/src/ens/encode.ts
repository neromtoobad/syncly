// Byte formats ENS records use. Kept small and dependency-free so web/ can mirror them.
import { concat, encodeAbiParameters, getAddress, hexToBytes, namehash, numberToHex, size, toHex, type Address, type Hex } from 'viem';

/** DNS wire format of a name ("writer.hiresyncly.eth" → 06writer0ahiresyncly03eth00). ENSv2 setters take this. */
export function dnsEncode(name: string): Hex {
  const parts = name.split('.').filter(Boolean);
  const out: number[] = [];
  for (const p of parts) {
    const b = new TextEncoder().encode(p);
    if (b.length > 255) throw new Error(`label too long: ${p}`);
    out.push(b.length, ...b);
  }
  out.push(0);
  return toHex(new Uint8Array(out));
}

/** ENSIP-11 coin type for an EVM chain; 60 for Ethereum mainnet. */
export const coinTypeFor = (chainId: number) => (chainId === 1 ? 60n : BigInt((0x80000000 | chainId) >>> 0));

/** ERC-7930 v1 interoperable address for an EIP-155 chain; address omitted = the chain's native asset. */
export function interop(chainId: number, address?: Address): Hex {
  let ref = numberToHex(chainId);
  if (ref.length % 2) ref = ('0x0' + ref.slice(2)) as Hex;
  const refLen = size(ref);
  const a = address ? getAddress(address) : undefined;
  return concat([
    '0x0001', // version 1
    '0x0000', // chain type: eip155
    numberToHex(refLen, { size: 1 }),
    ref,
    numberToHex(a ? 20 : 0, { size: 1 }),
    ...(a ? [a as Hex] : []),
  ]);
}

/** ENSIP-31 payment-preference value: entries concatenated, most preferred first. */
export const paymentPreference = (entries: { chainId: number; token?: Address }[]) => concat(entries.map((e) => interop(e.chainId, e.token)));

/** ENSIP-28 list of accounts a name operates on one chain: abi.encode(address, address, ...). */
export function accountsList(accounts: Address[]): Hex {
  return concat(accounts.map((a) => encodeAbiParameters([{ type: 'address' }], [a])));
}

/** ENSIP-28 proof value: abi.encode(uint256 expiresAt, bytes signature). */
export const consentProof = (expiresAt: bigint, signature: Hex) =>
  encodeAbiParameters([{ type: 'uint256' }, { type: 'bytes' }], [expiresAt, signature]);

/** ENSIP-28 EIP-712 typed data the account signs to say "this name operates me". */
export function consentTypedData(ensChainId: number, name: string, accountChainId: number, account: Address, expiresAt: bigint) {
  return {
    domain: { name: 'ENS Name Owned Accounts', version: '1', chainId: ensChainId },
    types: { Consent: [{ name: 'node', type: 'bytes32' }, { name: 'accountChainId', type: 'uint256' }, { name: 'account', type: 'address' }, { name: 'expiresAt', type: 'uint256' }] },
    primaryType: 'Consent' as const,
    message: { node: namehash(name), accountChainId: BigInt(accountChainId), account: getAddress(account), expiresAt },
  };
}

export const hexBytes = (h: Hex) => hexToBytes(h);
