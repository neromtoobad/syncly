'use client';
// The job page's "Sealed on Walrus" card: where the full-quality files are, who can open them, and the button that
// asks the Seal key servers. Before acceptance the same button shows their refusal; after it, the file opens here.
import { useEffect, useState } from 'react';
import { openAsVisitor, openSealed, suiAddress, type OpenResult, type Sealed, type SealedFile } from '@/sealed.ts';

const short = (s?: string, n = 6) => (s ? `${s.slice(0, n)}…${s.slice(-4)}` : '');
const mb = (b: number) => `${(b / 1e6).toFixed(1)} MB`;
const isVideo = (f: string) => /\.(mp4|webm)$/i.test(f);
const Lock = ({ open }: { open: boolean }) => (
  <svg className={`sealed__lock ${open ? 'open' : ''}`} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label={open ? 'open to the customer' : 'locked'}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d={open ? 'M8 11V7a4 4 0 0 1 7.5-2' : 'M8 11V7a4 4 0 0 1 8 0v4'} />
  </svg>
);

export default function SealedCard({ orderId, sealed: s, own, accepted, register }: {
  orderId: string; sealed: Sealed; own: boolean; accepted: boolean; register: (address: string) => Promise<void>;
}) {
  const [mine, setMine] = useState<string | null>(null);
  const [regErr, setRegErr] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, OpenResult | 'busy' | string>>({});
  const suiscan = (kind: 'tx' | 'object', id: string) => `${s.explorer}/${kind}/${id}`;

  // The customer's browser makes its key and registers the address with the order, once.
  useEffect(() => {
    if (!own) return;
    let live = true;
    (async () => {
      const a = await suiAddress(orderId, !s.customer);
      if (!live) return;
      setMine(a);
      if (a && !s.customer) await register(a).catch((e) => setRegErr(e.message));
    })();
    return () => { live = false; };
  }, [own, orderId, s.customer]);

  const granted = (f: SealedFile) => !!s.customer && s.grants.some((g) => g.fileId === f.fileId && g.address === s.customer) && !s.revokes.some((r) => r.fileId === f.fileId && r.address === s.customer);
  const other = own && mine && s.customer && mine !== s.customer;

  async function tryOpen(f: SealedFile) {
    setOpen((x) => ({ ...x, [f.fileId]: 'busy' }));
    const step = (what: string) => setOpen((x) => ({ ...x, [f.fileId]: what }));
    const r = own ? await openSealed(orderId, f, s, step) : await openAsVisitor(f, s, step);
    setOpen((x) => ({ ...x, [f.fileId]: r }));
  }

  // Videos first: they are what an Ad Campaign is bought for.
  const files = [...s.files].sort((a, b) => Number(isVideo(b.name)) - Number(isVideo(a.name)));
  return (
    <section className="card pad sealed" id="sealed">
      <div className="sealed__head">
        <h3 className="t">Sealed on Walrus</h3>
        <span className={`sealed__chip ${s.state === 'sealing' ? 'wait' : files.some(granted) ? 'open' : 'shut'}`}>
          {s.state === 'sealing' ? 'Sealing…' : s.state === 'failed' ? 'Not sealed' : files.length && files.every(granted) ? (own ? 'Open to you' : 'Open to the customer') : 'Locked'}
        </span>
      </div>
      <p className="sealed__lead">
        A sealed copy of every full-quality file is encrypted and stored on Walrus. It opens only with the customer’s own key, and only after the customer accepts the work.
        Until then the Seal key server refuses every request.
      </p>

      {s.state === 'sealing' && <p className="muted">Encrypting and storing {files.length ? `file ${files.length + 1}` : 'the files'} on Walrus. This takes about half a minute a file.</p>}
      {s.state === 'failed' && <p className="muted">Sealing didn’t finish ({s.error}). The files are delivered the usual way instead.</p>}

      <ul className="sealed__files">
        {files.map((f) => {
          const r = open[f.fileId];
          return (
            <li key={f.fileId}>
              <div className="sealed__row">
                <Lock open={granted(f)} />
                <span className="mono">{f.name}</span>
                <span className="muted">{mb(f.size)}</span>
                <span className="sealed__links">
                  <a href={`${s.walruscan ?? 'https://walruscan.com/testnet'}/blob/${f.blobId}`} target="_blank" rel="noreferrer">Walrus blob ↗</a>
                  <a href={suiscan('object', f.fileId)} target="_blank" rel="noreferrer">Sui record ↗</a>
                  <a href={suiscan('tx', f.tx)} target="_blank" rel="noreferrer">Sealed ↗</a>
                  {granted(f) && <a href={suiscan('tx', s.grants.find((g) => g.fileId === f.fileId)!.tx)} target="_blank" rel="noreferrer">Access given ↗</a>}
                </span>
                {!other && s.state !== 'sealing' && (
                  <button className="btn secondary sm" disabled={r === 'busy' || typeof r === 'string'} onClick={() => tryOpen(f)}>
                    {typeof r === 'string' ? `${r === 'busy' ? 'Opening' : r}…` : own ? 'Open original' : 'Try to open it'}
                  </button>
                )}
              </div>
              {r && typeof r === 'object' && (r.ok ? (
                <div className="sealed__opened">
                  {isVideo(f.name) ? <video src={r.url} controls playsInline /> : <img src={r.url} alt={f.name} />}
                  <div className="sealed__ok">
                    <b>Opened from Walrus in {(r.ms / 1000).toFixed(1)} s.</b> {r.matches ? 'Its fingerprint matches the file the team delivered.' : 'Warning: its fingerprint does not match.'}
                    <a className="btn primary sm" href={r.url} download={`${orderId}-${f.name}`}>Download ↓</a>
                  </div>
                </div>
              ) : (
                <div className={`sealed__no ${r.refused ? 'refused' : ''}`}>
                  <b>{r.refused ? 'Refused: no access.' : 'Couldn’t open it.'}</b> {r.message}
                  {r.refused && own && !accepted && ' Accept the work and this same button opens it.'}
                </div>
              ))}
            </li>
          );
        })}
      </ul>

      <div className="sealed__who">
        <div className="srow"><span className="lbl">Customer’s Sui key</span><span className="fill" /><span className="v mono">{s.customer ? short(s.customer, 8) : own ? 'making one in this browser…' : 'not yet registered'}</span></div>
        <div className="srow"><span className="lbl">Can open the files</span><span className="fill" /><span className="v">{files.length && files.every(granted) ? 'Syncly and the customer' : 'Syncly only'}</span></div>
        {s.receipt && (
          <div className="srow"><span className="lbl">Public receipt</span><span className="fill" /><span className="v">
            <a href={suiscan('object', s.receipt.publicationId)} target="_blank" rel="noreferrer">“Syncly jobs” entry #{s.receipt.entryId} ↗</a>
            {' · '}{s.receipt.revisions.map((v) => v.step).join(' → ')}
          </span></div>
        )}
      </div>
      {other && <div className="note">This order’s key was made in another browser. Open the job there to open the files.</div>}
      {regErr && <div className="error">{regErr}</div>}
      {own && <p className="muted small">The key that opens these files lives only in this browser. Download the files once they open.</p>}
      {!own && <p className="muted small">You’re viewing this job without its key. “Try to open it” makes a brand-new key in your browser and asks the Seal key servers for the file, so you can see them refuse it.</p>}
    </section>
  );
}
