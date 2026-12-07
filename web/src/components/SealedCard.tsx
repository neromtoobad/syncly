'use client';
// The job page's "Sealed on Walrus" card: where the full-quality files are, who can open them, and the button that
// asks the Seal key servers. Before acceptance the same button shows their refusal; after it, the file opens here.
import { useEffect, useState } from 'react';
import { openSealed, suiAddress, type OpenResult, type Sealed, type SealedFile } from '@/sealed.ts';

const short = (s?: string, n = 6) => (s ? `${s.slice(0, n)}…${s.slice(-4)}` : '');
const mb = (b: number) => `${(b / 1e6).toFixed(1)} MB`;
const isVideo = (f: string) => /\.(mp4|webm)$/i.test(f);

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
    const r = await openSealed(orderId, f, s, (step) => setOpen((x) => ({ ...x, [f.fileId]: step })));
    setOpen((x) => ({ ...x, [f.fileId]: r }));
  }

  const files = s.files;
  return (
    <section className="card pad sealed" id="sealed">
      <div className="sealed__head">
        <h3 className="t">Sealed on Walrus</h3>
        <span className={`sealed__chip ${s.state === 'sealing' ? 'wait' : files.some(granted) ? 'open' : 'shut'}`}>
          {s.state === 'sealing' ? 'Sealing…' : s.state === 'failed' ? 'Not sealed' : files.length && files.every(granted) ? 'Open to you' : 'Locked'}
        </span>
      </div>
      <p className="sealed__lead">
        The full-quality files are encrypted and stored on Walrus. They open only in the customer’s browser, and only after the customer accepts the work on Arc.
        Until then the Seal key servers refuse every request, ours included.
      </p>

      {s.state === 'sealing' && <p className="muted">Encrypting and storing {files.length ? `file ${files.length + 1}` : 'the files'} on Walrus. This takes about half a minute a file.</p>}
      {s.state === 'failed' && <p className="muted">Sealing didn’t finish ({s.error}). The files are delivered the usual way instead.</p>}

      <ul className="sealed__files">
        {files.map((f) => {
          const r = open[f.fileId];
          return (
            <li key={f.fileId}>
              <div className="sealed__row">
                <span className="mono">{f.name}</span>
                <span className="muted">{mb(f.size)}</span>
                <span className="sealed__links">
                  <a href={`https://walruscan.com/testnet/blob/${f.blobId}`} target="_blank" rel="noreferrer">Walrus blob ↗</a>
                  <a href={suiscan('object', f.fileId)} target="_blank" rel="noreferrer">Sui record ↗</a>
                  <a href={suiscan('tx', f.tx)} target="_blank" rel="noreferrer">Sealed ↗</a>
                  {granted(f) && <a href={suiscan('tx', s.grants.find((g) => g.fileId === f.fileId)!.tx)} target="_blank" rel="noreferrer">Access given ↗</a>}
                </span>
                {own && !other && (
                  <button className="btn secondary sm" disabled={r === 'busy' || typeof r === 'string'} onClick={() => tryOpen(f)}>
                    {typeof r === 'string' ? `${r === 'busy' ? 'Opening' : r}…` : 'Open original'}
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
                  {r.refused && !accepted && ' Accept the work on Arc and this same button opens it.'}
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
    </section>
  );
}
