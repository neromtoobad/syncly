// Pay with any token on Base: the customer's wallet swaps it into USDC through the Uniswap Trading API
// (check_approval → quote → Permit2 signature → swap), and the USDC lands in the customer's own wallet on
// Base, ready to move to Arc over CCTP. Syncly's server only relays the API calls (it holds the API key);
// every approval, signature and swap is signed here, in the customer's wallet.
import { createPublicClient, createWalletClient, custom, formatUnits, http, parseAbi, parseUnits, type Address, type Hex } from 'viem';
import { base } from 'viem/chains';
import { getProvider } from '@/wallet.ts';

export const BASE_USDC: Address = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
export const NATIVE: Address = '0x0000000000000000000000000000000000000000'; // the Trading API's name for ETH
export type Token = { symbol: string; address: Address; decimals: number };
/** Common tokens on Base. Any other ERC-20 can be pasted by address. */
export const BASE_TOKENS: Token[] = [
  { symbol: 'ETH', address: NATIVE, decimals: 18 },
  { symbol: 'WETH', address: '0x4200000000000000000000000000000000000006', decimals: 18 },
  { symbol: 'cbBTC', address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf', decimals: 8 },
  { symbol: 'USDT', address: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2', decimals: 6 },
  { symbol: 'DAI', address: '0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb', decimals: 18 },
  { symbol: 'AERO', address: '0x940181a94A35A4569E4529A3CDfB74e38FD98631', decimals: 18 },
  { symbol: 'DEGEN', address: '0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed', decimals: 18 },
];

const ERC20 = parseAbi(['function decimals() view returns (uint8)', 'function symbol() view returns (string)', 'function balanceOf(address) view returns (uint256)']);
export const basePub = createPublicClient({ chain: base, transport: http('https://base-rpc.publicnode.com') });
const baseWallet = (account: Address) => createWalletClient({ chain: base, transport: custom(getProvider()!), account });

async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/uniswap${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error ?? `Uniswap ${r.status}`);
  return j as T;
}
export const uniswapStatus = () => api<{ enabled: boolean; chainId: number; usdc: Address }>('');

/** Look a pasted token up on Base. */
export async function tokenInfo(address: Address): Promise<Token> {
  const [decimals, symbol] = await Promise.all([
    basePub.readContract({ address, abi: ERC20, functionName: 'decimals' }),
    basePub.readContract({ address, abi: ERC20, functionName: 'symbol' }).catch(() => 'token'),
  ]);
  return { address, decimals: Number(decimals), symbol: String(symbol) };
}

export async function balanceOf(t: Token, who: Address): Promise<number> {
  const raw = t.address === NATIVE ? await basePub.getBalance({ address: who }) : await basePub.readContract({ address: t.address, abi: ERC20, functionName: 'balanceOf', args: [who] });
  return Number(formatUnits(raw, t.decimals));
}

/** Switch the wallet to Base (adding it if the wallet doesn't know it). */
export async function ensureBase() {
  const p = getProvider()!;
  if (parseInt(String(await p.request({ method: 'eth_chainId' })), 16) === base.id) return;
  try {
    await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x2105' }] });
  } catch (e: any) {
    if (e?.code !== 4902 && !/unrecognized|not added|unknown chain/i.test(String(e?.message))) throw e;
    await p.request({ method: 'wallet_addEthereumChain', params: [{ chainId: '0x2105', chainName: 'Base', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: ['https://mainnet.base.org'], blockExplorerUrls: ['https://basescan.org'] }] });
  }
}

export type Quote = { raw: any; usdcOut: number; gasUsd: number | null; route: string };

/** The token the payee asked for on Base, from its ENS payment-preference; USDC if that record isn't readable. */
export const USDC_BASE: Token = { symbol: 'USDC', address: BASE_USDC, decimals: 6 };

/** What the customer would get in `out` (the payee's token on Base) for `amount` of `t`. */
export async function quoteToUsdc(t: Token, amount: string, who: Address, out: Token = USDC_BASE): Promise<Quote> {
  const q = await api('/quote', { tokenIn: t.address, tokenOut: out.address, amount: parseUnits(amount, t.decimals).toString(), swapper: who });
  const got = q?.quote?.output?.amount ?? q?.quote?.amountOut ?? '0';
  const route = (q?.quote?.route?.[0] ?? []).map((p: any) => p?.type).filter(Boolean).join(' → ') || q?.routing || 'Uniswap';
  return { raw: q, usdcOut: Number(formatUnits(BigInt(got), out.decimals)), gasUsd: q?.quote?.gasFeeUSD != null ? Number(q.quote.gasFeeUSD) : null, route };
}

export type SwapStep = 'approve' | 'approving' | 'sign' | 'swap' | 'swapping';

/** The whole swap, from the customer's wallet: approve Permit2 if needed, sign the permit, send the swap. */
export async function swapToUsdc(t: Token, amount: string, who: Address, onStep: (s: SwapStep, tx?: Hex) => void, out: Token = USDC_BASE): Promise<{ tx: Hex; usdc: number }> {
  await ensureBase();
  const wallet = baseWallet(who);
  const raw = parseUnits(amount, t.decimals).toString();
  if (t.address !== NATIVE) {
    const a = await api('/check_approval', { walletAddress: who, token: t.address, amount: raw });
    if (a?.approval) {
      onStep('approve');
      const h = await wallet.sendTransaction({ to: a.approval.to, data: a.approval.data, value: BigInt(a.approval.value ?? 0) });
      onStep('approving', h);
      const r = await basePub.waitForTransactionReceipt({ hash: h });
      if (r.status !== 'success') throw new Error('The approval failed on Base. Nothing was swapped.');
    }
  }
  // quote again right before signing so the price is fresh
  const q = (await quoteToUsdc(t, amount, who, out)).raw;
  if (!['CLASSIC', 'WRAP', 'UNWRAP'].includes(q?.routing)) throw new Error(`Uniswap offered a ${q?.routing ?? 'different'} route, which this checkout doesn't send. Try another amount.`);
  let signature: Hex | undefined;
  if (q.permitData) {
    onStep('sign');
    const { domain, types, values } = q.permitData;
    const primaryType = Object.keys(types).find((k) => k !== 'EIP712Domain')!;
    signature = await wallet.signTypedData({ domain, types, primaryType, message: values } as any);
  }
  const s = await api('/swap', { quote: q.quote, ...(signature ? { signature, permitData: q.permitData } : {}) });
  const tx = s?.swap;
  if (!tx?.to || !tx?.data || tx.data === '0x') throw new Error('Uniswap returned no swap to send. Try again.');
  onStep('swap');
  const before = await balanceOf(out, who);
  const hash = await wallet.sendTransaction({ to: tx.to, data: tx.data, value: BigInt(tx.value ?? 0), ...(tx.gasLimit ? { gas: BigInt(tx.gasLimit) } : {}) });
  onStep('swapping', hash);
  const r = await basePub.waitForTransactionReceipt({ hash });
  if (r.status !== 'success') throw new Error('The swap reverted on Base (the price moved). Your tokens are still in your wallet.');
  const after = await balanceOf(out, who);
  return { tx: hash, usdc: Math.max(0, after - before) };
}
