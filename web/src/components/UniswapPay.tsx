'use client';
// "Any token on Base": swap whatever the customer holds on Base into USDC with Uniswap, then bring it to Arc,
// where Syncly is paid. The route is fixed: USDC on Base out, Arc as the end (the server also allows only USDC out).
// See web/src/uniswap.ts for the Trading API flow.
import { useEffect, useState } from 'react';
import { isAddress, type Address, type Hex } from 'viem';
import { short } from '@/wallet.ts';
import { BASE_TOKENS, USDC_BASE, balanceOf, quoteToUsdc, swapToUsdc, tokenInfo, type Quote, type SwapStep, type Token } from '@/uniswap.ts';

const fmt = (n: number, d = 2) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d);
const STEP_LABEL: Record<SwapStep, string> = {
  approve: 'Approve Permit2 for this token in your wallet…',
  approving: 'Waiting for the approval on Base…',
  sign: 'Sign the Permit2 message in your wallet (free, no gas)…',
  swap: 'Confirm the swap in your wallet…',
  swapping: 'Swapping on Uniswap…',
};

export function UniswapPay({ who, connect, onSwapped, onError }: { who: Address | null; connect: () => Promise<Address>; onSwapped: (usdc: number) => void; onError: (m: string | null) => void }) {
  const out: Token = USDC_BASE; // Syncly settles in USDC: swap into USDC on Base, then bring it to Arc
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

  return (
    <>
      <p className="muted" style={{ fontSize: 13.5, margin: 0, lineHeight: 1.5 }}>Syncly is paid in USDC on Arc. Swap what you hold on Base into USDC here, then bring it to Arc in the next step.</p>
      <div className="bm-row">
        <label className="field">Pay with<select value={pick} onChange={(e) => setPick(e.target.value)}>
          {BASE_TOKENS.map((t) => <option key={t.symbol} value={t.symbol}>{t.symbol}</option>)}
          <option value="other">Another token…</option>
        </select></label>
        <label className="field">Amount<input type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      </div>
      {pick === 'other' && <label className="field">Token address on Base<input className="mono" placeholder="0x…" value={custom} onChange={(e) => setCustom(e.target.value.trim())} /></label>}
      <p className="bm-est">
        {!who ? 'Swap ETH or any token you hold on Base into USDC with Uniswap, then move it to Arc. Your wallet signs every step.'
          : note ?? (quote ? <>You get about <b>{fmt(quote.usdcOut)} {out.symbol}</b> on Base{quote.gasUsd != null ? <> · gas about ${fmt(quote.gasUsd, 3)}</> : null} · route {quote.route}{bal != null && token ? <> · you hold {fmt(bal, 5)} {token.symbol}</> : null}</> : token ? 'Getting a Uniswap quote…' : 'Pick a token.')}
      </p>
      {got != null && tx && (
        <div className="bm-done">
          Swapped. {fmt(got)} {out.symbol} is in your wallet on Base · <a href={`https://basescan.org/tx/${tx}`} target="_blank" rel="noreferrer">{short(tx)} ↗</a>
          <button className="btn primary block" style={{ marginTop: 10 }} onClick={() => onSwapped(got)}>Bring {fmt(got)} USDC from Base to Arc</button>
        </div>
      )}
      {!(got != null && tx) && (
        <button className="btn primary block" disabled={!!busy || !token || !(Number(amount) > 0) || (!!who && !quote)} onClick={run}>
          {busy ?? (who ? (quote ? `Swap ${amount} ${token?.symbol} for ${fmt(quote.usdcOut)} ${out.symbol}` : 'Waiting for a quote') : 'Connect your wallet')}
        </button>
      )}
      {busy && tx && <p className="muted" style={{ margin: 0, fontSize: 13 }}>Swap sent · <a href={`https://basescan.org/tx/${tx}`} target="_blank" rel="noreferrer">{short(tx)} ↗</a></p>}
      <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Powered by the Uniswap Trading API (v2, v3 and v4 pools on Base). The USDC goes to your own wallet, and Syncly never holds it.</p>
    </>
  );
}
