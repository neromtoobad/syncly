'use client';
// "Your domain" in the site editor: the owner's own address for their site, $50 a year paid in naira. They pay for
// the year, type the domain, and add the records where they bought it. The tab checks on it while it's open; the
// server keeps checking after they leave and emails them when it's live.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib.tsx';

export type DomainRecord = { type: 'A' | 'CNAME' | 'TXT'; name: string; host: string; value: string; found: boolean };
export type Domain = { host: string; apex?: string; status: 'pending' | 'live'; records: DomainRecord[]; checkedAt?: string; liveAt?: string };
type State = { domain: Domain | null; url: string; ready: boolean; on: boolean; usd: number; ngn: number | null; paidUntil: string | null; paid: boolean; canRenew: boolean; paying: { host: string | null; since: string } | null };

const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`;
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export default function DomainTab({ token, name, onChange }: { token: string; name: string; onChange: (d: Domain | null, url?: string) => void }) {
  const [st, setSt] = useState<State | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState<'pay' | 'add' | 'check' | 'remove' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const tell = useRef(onChange); tell.current = onChange; // the parent passes a new function every render
  const take = useCallback((r: State) => { setSt(r); tell.current(r.domain, r.url); }, []);
  const load = useCallback((quiet = true) => api<State>(`/api/site-edit/${token}/domain`).then(take).catch((e) => { if (!quiet) setErr(e.message); }), [token, take]);
  useEffect(() => { void load(false); }, [load]);
  // Look again while something is on its way: every 5 s while a payment is open, every 30 s while records are missing.
  const waitingPay = !!st?.paying && !st.paid, waitingDns = st?.domain?.status === 'pending';
  useEffect(() => {
    if (!waitingPay && !waitingDns) return;
    const t = setInterval(() => void load(), waitingPay ? 5000 : 30_000);
    return () => clearInterval(t);
  }, [waitingPay, waitingDns, load]);

  async function act(kind: NonNullable<typeof busy>, fn: () => Promise<unknown>) {
    setBusy(kind); setErr(null);
    try { await fn(); } catch (e: any) { setErr(e.message); } finally { setBusy(null); }
  }
  const pay = (withDomain: boolean) => {
    const w = window.open('', '_blank'); // opened on the click itself, so the browser doesn't block it
    void act('pay', async () => {
      try {
        const r = await api<{ url: string }>(`/api/site-edit/${token}/domain/pay`, { method: 'POST', body: JSON.stringify(withDomain ? { domain: input } : {}) });
        if (w) w.location.href = r.url; else window.location.href = r.url;
        await load();
      } catch (e) { w?.close(); throw e; }
    });
  };
  const connect = () => act('add', async () => take(await api<State>(`/api/site-edit/${token}/domain`, { method: 'POST', body: JSON.stringify({ domain: input }) })));
  const check = () => act('check', () => load(false));
  const drop = () => {
    if (!st?.domain || !confirm(`Take ${name} off ${st.domain.host}? Your Syncly link keeps working, and your paid year stays.`)) return;
    void act('remove', async () => take(await api<State>(`/api/site-edit/${token}/domain`, { method: 'DELETE' })));
  };
  const copy = (v: string) => { void navigator.clipboard?.writeText(v); setCopied(v); setTimeout(() => setCopied((c) => (c === v ? null : c)), 1500); };

  if (!st) return <div className="form"><p className="muted">{err ?? 'Loading…'}</p></div>;
  const price = st.ngn ? naira(st.ngn) : `$${st.usd}`;
  const box = (
    <label className="field">Your domain<span className="hint">With or without www, like yourbusiness.com or www.yourbusiness.com.</span>
      <input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={input} placeholder="yourbusiness.com" onChange={(e) => setInput(e.target.value)} />
    </label>
  );
  const year = st.paidUntil && (
    <p className="hint">{st.paid ? `Paid until ${day(st.paidUntil)}.` : `Your year ended on ${day(st.paidUntil)}.`}
      {st.canRenew && st.paid && <> <button type="button" className="sedit__textbtn" onClick={() => pay(false)} disabled={!!busy}>Renew for another year ({price})</button></>}
    </p>
  );
  const problem = err && <p className="warn">{err}</p>;

  // Not paid (or the year ended): type the domain and pay; it connects by itself once the payment lands.
  if (!st.domain && !st.paid) return (
    <div className="form">
      <p className="muted sedit__lead">Put your site on your own address, like www.yourbusiness.com, for <b>${st.usd} a year</b>, paid in naira ({price} today). Use a domain you already own, from Whogohost, Namecheap, GoDaddy, Qservers or any other seller. It stays yours.</p>
      {!st.ready && <p className="warn">Accept your site on your order page first. Then you can put it on your own domain.</p>}
      {st.ready && !st.on && <p className="warn">Connecting your own domain isn’t switched on yet. Reply to your delivery email and we’ll do it for you.</p>}
      {waitingPay ? <>
        <div className="sedit__dom"><b>Waiting for your payment…</b><p className="hint">Pay in the tab that just opened. This page carries on by itself once it’s paid{st.paying?.host ? `, and connects ${st.paying.host}` : ''}.</p></div>
        <div className="row"><button type="button" className="btn ghost sm" onClick={() => pay(!!st.paying?.host)} disabled={!!busy}>Open the payment again</button></div>
      </> : <>
        {box}
        <div className="row"><button type="button" className="btn primary sm" onClick={() => pay(true)} disabled={!input.trim() || !!busy || !st.on || !st.ready}>{busy === 'pay' ? 'Opening payment…' : `Pay ${price} for a year`}</button></div>
        <p className="hint">Bank transfer or a Nigerian card, through Bachs. No domain yet? Buy one from any domain seller first, then come back here.</p>
      </>}
      {year}{problem}
    </div>
  );

  // Paid, with no domain on it right now: connect one.
  if (!st.domain) return (
    <div className="form">
      <p className="muted sedit__lead">Your year is paid. Type the domain to put your site on.</p>
      {box}
      <div className="row"><button type="button" className="btn primary sm" onClick={connect} disabled={!input.trim() || !!busy}>{busy === 'add' ? 'Connecting…' : 'Connect my domain'}</button></div>
      {year}{problem}
    </div>
  );

  const d = st.domain, live = d.status === 'live', missing = d.records.filter((r) => !r.found).length;
  return (
    <div className="form">
      {live ? (
        <div className="sedit__dom live">
          <b>Live at <a href={`https://${d.host}`} target="_blank" rel="noopener">{d.host} ↗</a></b>
          <p className="hint">Google, link previews and your QR posters now use this address{d.apex ? `, and ${d.apex} opens it too` : ''}. Your Syncly link still works.</p>
        </div>
      ) : (
        <div className="sedit__dom">
          <b>Waiting for {d.host}</b>
          <p className="hint">Add {d.records.length === 1 ? 'this record' : `these ${d.records.length} records`} where you bought your domain, in its DNS settings (sometimes called “DNS management” or “Zone editor”). We do the rest, usually within an hour, sometimes up to a day, and email you when it’s live.</p>
        </div>
      )}
      {(!live || missing > 0) && (
        <div className="sedit__recs" role="table" aria-label="DNS records to add">
          <div className="sedit__rec head" role="row"><span role="columnheader">Type</span><span role="columnheader">Name / Host</span><span role="columnheader">Value / Points to</span><span role="columnheader" /></div>
          {d.records.map((r) => (
            <div key={r.type + r.host} className="sedit__rec" role="row">
              <span role="cell" className="mono">{r.type}</span>
              <span role="cell"><button type="button" className="copy mono" onClick={() => copy(r.name)} title="Tap to copy">{r.name}</button></span>
              <span role="cell"><button type="button" className="copy mono" onClick={() => copy(r.value)} title="Tap to copy">{r.value}</button></span>
              <span role="cell" className={r.found ? 'ok' : 'wait'}>{r.found ? 'Found ✓' : 'Not yet'}</span>
            </div>
          ))}
        </div>
      )}
      {copied && <p className="hint">Copied.</p>}
      {!live && <p className="hint">Tap a name or value to copy it. “@” means the domain itself: some sellers want that box left empty. If a record with the same name and type is already there, change it instead of adding a second one.</p>}
      <div className="row">
        {!live && <button type="button" className="btn primary sm" onClick={check} disabled={!!busy}>{busy === 'check' ? 'Checking…' : 'Check now'}</button>}
        <button type="button" className="btn ghost sm" onClick={drop} disabled={!!busy}>{busy === 'remove' ? 'Removing…' : live ? 'Remove or change domain' : 'Remove this domain'}</button>
      </div>
      {year}{problem}
    </div>
  );
}
