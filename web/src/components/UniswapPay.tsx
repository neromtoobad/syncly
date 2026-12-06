'use client';
// "Any token on Base": swap whatever the customer holds on Base into the token the payee asks for, then
// send it where the payee wants it. Both come from the payee's ENS name: its ENSIP-31 payment-preference,
// read here in the browser. The Base entry picks the swap's token out; the first entry picks the end of the
// route (Arc: hand the USDC to the CCTP bridge tab; Base: the swap is the last step). See web/src/uniswap.ts
// for the Trading API flow.
import { useEffect, useState } from 'react';
import { isAddress, type Address, type Hex } from 'viem';
import { short } from '@/wallet.ts';
import { useApi } from '@/lib.tsx';
import { CHAIN_NAME, ENS_PARENT, ensCfgFor, readPaymentPreference } from '@/ens.ts';
import { BASE_TOKENS, USDC_BASE, balanceOf, quoteToUsdc, swapToUsdc, tokenInfo, type Quote, type SwapStep, type Token } from '@/uniswap.ts';

type Pref = { chainId: number; token: Address | null };
const BASE = 8453, ARC = 5042;

/** The payee's ENS payment-preference, and what it means for this swap. */
function usePayee(payee: string) {
  const { data: fleet } = useApi<{ chain: string }>('/api/agents');
  const [pref, setPref] = useState<Pref[] | null | undefined>(undefined); // undefined while reading
  const [other, setOther] = useState<Token | null>(null);
  useEffect(() => {
    const cfg = ensCfgFor(fleet?.chain);
    if (!cfg) return;
    let live = true;
    readPaymentPreference(cfg, payee).then((p) => live && setPref(p)).catch(() => live && setPref(null));
    return () => { live = false; };
  }, [fleet?.chain, payee]);
  const onBase = pref?.find((p) => p.chainId === BASE && p.token)?.token ?? null;
  const isUsdc = !!onBase && onBase.toLowerCase() === USDC_BASE.address.toLowerCase();
  useEffect(() => {
    if (!onBase || isUsdc) return;
    tokenInfo(onBase).then(setOther).catch(() => setOther(null));
  }, [onBase, isUsdc]);
  // ENS unreadable → Syncly's default (USDC), and the page says so
  const out: Token | null = pref === null ? USDC_BASE : !onBase ? null : isUsdc ? USDC_BASE : other;
  const end = pref === null ? ARC : pref?.[0]?.chainId ?? null; // where the money should finish
  return { pref, out, end, app: `https://app.ens.domains/${payee}` };
}

const where = (p: Pref[]) => p.map((x) => `USDC on ${CHAIN_NAME[x.chainId] ?? `chain ${x.chainId}`}`).join(', then ');

const fmt = (n: number, d = 2) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d);
const STEP_LABEL: Record<SwapStep, string> = {
  approve: 'Approve Permit2 for this token in your wallet…',
  approving: 'Waiting for the approval on Base…',
  sign: 'Sign the Permit2 message in your wallet (free, no gas)…',
  swap: 'Confirm the swap in your wallet…',
  swapping: 'Swapping on Uniswap…',
};

export function UniswapPay({ who, connect, onSwapped, onError, payee = ENS_PARENT }: { who: Address | null; connect: () => Promise<Address>; onSwapped: (usdc: number) => void; onError: (m: string | null) => void; payee?: string }) {
  const { pref, out, end, app } = usePayee(payee);
  const [pick, setPick] = useState(BASE_TOKENS[0].symbol);
  const [custom, setCustom] = useState('');
  const [token, setToken] = useState<Token | null>(BASE_TOKENS[0]);
  const [amount, setAmount] = useState('0.002');
  const [bal, setBal] = useState<number | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tx, setTx] = useState<Hex | null>(null);
  const [got, setGot] = useState<number | null>(null);

  // which token: one from the list, or a pasted address looked up on Base
  useEffect(() => {
    if (pick !== 'other') { setToken(BASE_TOKENS.find((t) => t.symbol === pick)!); return; }
    setToken(null);
    if (!isAddress(custom)) return;
    let live = true;
    tokenInfo(custom as Address).then((t) => live && setToken(t)).catch(() => live && setNote('That address is not a token on Base.'));
    return () => { live = false; };
  }, [pick, custom]);

  // balance and a fresh quote whenever the inputs change
  useEffect(() => {
    setQuote(null); setNote(null);
    if (!who || !token || !out) return;
    balanceOf(token, who).then(setBal).catch(() => setBal(null));
    if (!(Number(amount) > 0)) return;
    let live = true;
    const t = setTimeout(async () => {
      try { const q = await quoteToUsdc(token, amount, who, out); if (live) setQuote(q); }
      catch (e: any) { if (live) setNote(/no quotes|no route/i.test(e.message) ? `Uniswap has no route from ${token.symbol} to ${out.symbol} for that amount.` : e.message); }
    }, 450);
    return () => { live = false; clearTimeout(t); };
  }, [who, token, amount, out]);

  async function run() {
    onError(null); setTx(null); setGot(null);
    try {
      const a = who ?? (await connect());
      if (!token || !out) return;
      const r = await swapToUsdc(token, amount, a, (s, h) => { setBusy(STEP_LABEL[s]); if (h && s === 'swapping') setTx(h); }, out);
      setTx(r.tx); setGot(r.usdc);
      balanceOf(token, a).then(setBal).catch(() => {});
    } catch (e: any) {
      const m = String(e?.shortMessage ?? e?.message ?? e);
      onError(e?.code === 4001 || /reject|denied|cancel/i.test(m) ? 'You cancelled in your wallet. Nothing was swapped.' : m.split('\n')[0]);
    } finally { setBusy(null); }
  }

  const payeeLine = pref === undefined ? <>Reading where <b className="mono">{payee}</b> wants to be paid, from ENS…</>
    : pref === null ? <>Couldn’t read <b className="mono">{payee}</b> on ENS just now, so this uses Syncly’s default: USDC on Base, then Arc.</>
    : pref.length ? <><b className="mono">{payee}</b> asks on ENS to be paid in {where(pref)}. <a href={app} target="_blank" rel="noreferrer">See the record ↗</a></>
    : <><b className="mono">{payee}</b> has no payment preference on ENS.</>;
  if (pref !== undefined && !out) {
    return <p className="bm-est">{payeeLine} It lists no token on Base that Syncly settles in, so paying with another token through Uniswap is off for this payee.</p>;
  }
  const endName = end != null ? CHAIN_NAME[end] ?? `chain ${end}` : 'Arc';
  return (
    <>
      <p className="muted" style={{ fontSize: 13.5, margin: 0, lineHeight: 1.5 }}>{payeeLine}</p>
      <div className="bm-row">
        <label className="field">Pay with<select value={pick} onChange={(e) => setPick(e.target.value)}>
          {BASE_TOKENS.map((t) => <option key={t.symbol} value={t.symbol}>{t.symbol}</option>)}
          <option value="other">Another token…</option>
        </select></label>
        <label className="field">Amount<input type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      </div>
      {pick === 'other' && <label className="field">Token address on Base<input className="mono" placeholder="0x…" value={custom} onChange={(e) => setCustom(e.target.value.trim())} /></label>}
      <p className="bm-est">
        {!who ? `Swap ETH or any token you hold on Base into ${out?.symbol ?? 'USDC'} with Uniswap${end === ARC ? ', then move it to Arc' : ''}. Your wallet signs every step.`
          : note ?? (quote ? <>You get about <b>{fmt(quote.usdcOut)} {out?.symbol ?? 'USDC'}</b> on Base{quote.gasUsd != null ? <> · gas about ${fmt(quote.gasUsd, 3)}</> : null} · route {quote.route}{bal != null && token ? <> · you hold {fmt(bal, 5)} {token.symbol}</> : null}</> : token ? 'Getting a Uniswap quote…' : 'Pick a token.')}
      </p>
      {got != null && tx && (
        <div className="bm-done">
          Swapped. {fmt(got)} {out?.symbol ?? 'USDC'} is in your wallet on Base · <a href={`https://basescan.org/tx/${tx}`} target="_blank" rel="noreferrer">{short(tx)} ↗</a>
          {end === BASE
            ? <p style={{ margin: '8px 0 0' }}>That’s where {payee} asked to be paid, so you can pay from Base now.</p>
            : end === ARC
              ? <button className="btn primary block" style={{ marginTop: 10 }} onClick={() => onSwapped(got)}>Bring {fmt(got)} USDC from Base to Arc, {payee}’s first choice</button>
              : <p style={{ margin: '8px 0 0' }}>{payee} asks to be paid on {endName}, which this page can’t bridge to yet.</p>}
        </div>
      )}
      {!(got != null && tx) && (
        <button className="btn primary block" disabled={!!busy || !token || !(Number(amount) > 0) || (!!who && !quote)} onClick={run}>
          {busy ?? (who ? (quote ? `Swap ${amount} ${token?.symbol} for ${fmt(quote.usdcOut)} ${out?.symbol ?? 'USDC'}` : 'Waiting for a quote') : 'Connect your wallet')}
        </button>
      )}
      {busy && tx && <p className="muted" style={{ margin: 0, fontSize: 13 }}>Swap sent · <a href={`https://basescan.org/tx/${tx}`} target="_blank" rel="noreferrer">{short(tx)} ↗</a></p>}
      <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Powered by the Uniswap Trading API (v2, v3 and v4 pools on Base). The token and the route come from the payee’s ENS name; the money goes to your own wallet, and Syncly never holds it.</p>
    </>
  );
}
