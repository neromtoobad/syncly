// Pay with any token: a thin proxy to the Uniswap Trading API, so the API key stays on the server.
// The customer's own wallet signs and sends everything; we only relay quotes and swap calldata.
// Scope is narrow on purpose: Base only, and the token out is always Base USDC (fixed here). That
// matches the second entry of every agent's ENS payment-preference (see ens/records.ts); the checkout
// does not read that record to choose the token.
import { getAddress, isAddress } from 'viem';

const API = process.env.UNISWAP_API ?? 'https://trade-api.gateway.uniswap.org/v1';
const KEY = () => process.env.UNISWAP_API_KEY?.trim();
export const UNI_CHAIN = 8453; // Base
export const UNI_USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
export const uniswapEnabled = () => !!KEY();
// Uniswap's agent attribution: an AI-agent-built integration, but every swap is the customer's own decision.
const AGENT_INFO = JSON.stringify({ decision_origin: 'human_mediated', integration_name: 'syncly-pay-any-token', version: '1.0.0' });

async function post(path: string, body: unknown) {
  const r = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-api-key': KEY()!, 'x-agent-info': AGENT_INFO },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  let json: any;
  try { json = JSON.parse(text); } catch { json = { detail: text.slice(0, 300) }; }
  if (!r.ok) throw Object.assign(new Error(json?.detail ?? json?.errorCode ?? `Uniswap ${r.status}`), { status: r.status, body: json });
  return json;
}

const addr = (a: unknown, what: string) => {
  if (typeof a !== 'string' || !isAddress(a)) throw Object.assign(new Error(`bad ${what}`), { status: 400 });
  return getAddress(a);
};
const amt = (a: unknown) => {
  if (typeof a !== 'string' || !/^[0-9]{1,40}$/.test(a) || BigInt(a) === 0n) throw Object.assign(new Error('bad amount'), { status: 400 });
  return a;
};

/** Does the wallet need to approve Permit2 for this token first? Returns the approval tx or null. */
export async function checkApproval(b: any) {
  return post('/check_approval', { walletAddress: addr(b.walletAddress, 'wallet'), token: addr(b.token, 'token'), amount: amt(b.amount), chainId: UNI_CHAIN });
}

// The browser asks for the token the payee's ENS payment-preference names on Base; the server only lets it
// through if it is one Syncly settles in, so a wrong or hostile record can't turn this into a general swap.
const ALLOWED_OUT = new Set([getAddress(UNI_USDC)]);

/** Quote an exact-input swap of the customer's token into the payee's token on Base (USDC). */
export async function quote(b: any) {
  const tokenIn = addr(b.tokenIn, 'token');
  const tokenOut = b.tokenOut == null ? getAddress(UNI_USDC) : addr(b.tokenOut, 'token out');
  if (!ALLOWED_OUT.has(tokenOut)) throw Object.assign(new Error('Syncly only settles in USDC'), { status: 400 });
  if (tokenIn === tokenOut) throw Object.assign(new Error('That is already USDC'), { status: 400 });
  return post('/quote', {
    type: 'EXACT_INPUT',
    amount: amt(b.amount),
    tokenIn,
    tokenOut,
    tokenInChainId: UNI_CHAIN,
    tokenOutChainId: UNI_CHAIN,
    swapper: addr(b.swapper, 'wallet'),
    slippageTolerance: 0.5,
    routingPreference: 'BEST_PRICE',
    protocols: ['V2', 'V3', 'V4'],
  });
}

/** Swap calldata for a quote (with the Permit2 signature when the quote asked for one). */
export async function swap(b: any) {
  if (!b?.quote || typeof b.quote !== 'object') throw Object.assign(new Error('missing quote'), { status: 400 });
  if (Number(b.quote.chainId ?? UNI_CHAIN) !== UNI_CHAIN) throw Object.assign(new Error('Base only'), { status: 400 });
  const body: any = { quote: b.quote };
  if (b.signature) { body.signature = b.signature; body.permitData = b.permitData; }
  const out = await post('/swap', body);
  // never relay a transaction that isn't for Base
  if (out?.swap && Number(out.swap.chainId) !== UNI_CHAIN) throw Object.assign(new Error('Uniswap returned another chain'), { status: 502 });
  return out;
}
