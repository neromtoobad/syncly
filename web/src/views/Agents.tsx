'use client';
// /agents and /agent/<role>: every Syncly agent by its ENS name. The page reads each name from ENS
// in the browser (ens.ts), so what it shows is what anyone resolving the name would see.
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Avatar, Check, ROLE_NAME, ROLES, Sprite, tint, useApi } from '@/lib.tsx';
import { CHAIN_NAME, ensCfgFor, readAgent, type AgentIdentity, type EnsCfg } from '@/ens.ts';

type Fleet = EnsCfg & {
  deployed: boolean;
  resolver: string | null;
  app: string;
  explorer: string;
  sync: { at: string; changed: string[]; tx?: string; error?: string; skipped?: string } | null;
  agents: { role: string; name: string; address: string | null; does: string; services: string[]; work: any; app: string }[];
};

const MERGED: Record<string, string> = {
  flyers: 'content-kit', 'product-photos': 'content-kit', 'content-pack': 'content-kit',
  'motion-ad': 'ad-campaign', 'ad-launch': 'ad-campaign',
  'get-found': 'get-customers', 'find-customers': 'get-customers',
  'money-report': 'money-desk', 'buy-smart': 'money-desk',
};
const SERVICE_NAME: Record<string, string> = { website: 'Business Website', 'content-kit': 'Content Kit', 'ad-campaign': 'Ad Campaign', 'get-customers': 'Get Customers', 'money-desk': 'Money Desk', 'research-brief': 'Market Research', 'lead-list': 'Lead List', 'local-business-finder': 'Local Business Finder', 'best-price': 'Best Price Finder', 'vendor-check': 'Check Before You Pay', 'video-ad': 'Video Ad', 'ai-answer-audit': 'AI Answer Audit' };

const short = (a?: string | null) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '—');
const pct = (x: number | null | undefined) => (x == null ? '—' : `${Math.round(x * 100)}%`);

function useIdentity(cfg: EnsCfg | null, name: string | undefined) {
  const [id, setId] = useState<AgentIdentity | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!cfg || !name) return;
    let live = true;
    setLoading(true);
    readAgent(cfg, name).then((x) => { if (live) { setId(x); setLoading(false); } }).catch(() => live && setLoading(false));
    return () => { live = false; };
  }, [cfg?.chain, cfg?.universalResolver, name]);
  return { id, loading };
}

function Badge({ ok, children, title }: { ok: boolean | null; children: React.ReactNode; title?: string }) {
  const style = ok === null ? { background: 'var(--paper-2)', color: 'var(--muted)' } : ok ? { background: 'var(--accent-soft)', color: 'var(--accent-ink)' } : { background: 'var(--bad-soft)', color: 'var(--bad)' };
  return <span className="chip" title={title} style={{ ...style, border: 0, fontSize: 12.5, padding: '5px 10px' }}>{ok ? <Check size={13} /> : null}{children}</span>;
}

function Payments({ list }: { list: AgentIdentity['payment'] }) {
  if (!list.length) return <span className="muted">—</span>;
  return <>{list.map((p, i) => <span key={i}>{i ? ', then ' : ''}USDC on {CHAIN_NAME[p.chainId] ?? `chain ${p.chainId}`}</span>)}</>;
}

function AgentCard({ cfg, a }: { cfg: EnsCfg; a: Fleet['agents'][number] }) {
  const { id, loading } = useIdentity(cfg, a.name);
  const resolves = loading ? null : !!id?.address && !!a.address && id.address.toLowerCase() === a.address.toLowerCase();
  const w = id?.context?.work ?? a.work;
  return (
    <Link href={`/agent/${a.role}`} className="card" style={{ display: 'grid', gridTemplateColumns: '64px 1fr', gap: 16, padding: 18, textDecoration: 'none', color: 'inherit', alignItems: 'start' }}>
      <Avatar role={a.role} xl />
      <div style={{ minWidth: 0 }}>
        <div className="mono" style={{ fontSize: 15, fontWeight: 600, overflowWrap: 'anywhere' }}>{a.name}</div>
        <div className="muted" style={{ fontSize: 14, margin: '4px 0 10px', lineHeight: 1.45 }}>{id?.description || a.does}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          <Badge ok={resolves} title="The name resolves on ENS to this agent's own wallet">{loading ? 'Reading ENS…' : resolves ? 'Resolves on ENS' : 'Not on ENS yet'}</Badge>
          {!loading && id?.account && <Badge ok={id.account.verified} title="The wallet signed an ENSIP-28 consent naming this ENS name">{id.account.verified ? 'Wallet signed' : 'Signature missing'}</Badge>}
        </div>
        <div className="mono muted" style={{ fontSize: 12.5, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          {a.role === 'cfo'
            ? <><span>{w?.decisionsOnChain ?? 0} decisions on-chain</span><span>{w?.escalatedToOwner ?? 0} sent to the owner</span></>
            : <><span>{w?.jobs ?? 0} jobs</span><span>{pct(w?.acceptanceRate)} accepted</span><span>{w?.toolPayments ?? 0} tool payments</span></>}
        </div>
      </div>
    </Link>
  );
}

export function Agents() {
  const { data: fleet, error } = useApi<Fleet>('/api/agents');
  const router = useRouter();
  const [q, setQ] = useState('');
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const name = q.trim().toLowerCase();
    const role = name.replace(/\.?hiresyncly\.eth$/, '').split('.')[0];
    if (fleet?.agents.some((a) => a.role === role)) router.push(`/agent/${role}`);
  };
  const cfg = ensCfgFor(fleet?.chain);
  return (
    <main className="wrap" style={{ padding: '48px var(--inner) 96px' }}>
      <div className="eyebrow">Agents with names</div>
      <h1 style={{ fontSize: 'clamp(34px, 5vw, 56px)', letterSpacing: '-0.035em', lineHeight: 1.04, margin: '8px 0 14px', maxWidth: 820 }}>Hire an agent by its name</h1>
      <p className="muted" style={{ fontSize: 'var(--lede)', lineHeight: 1.55, maxWidth: 720, margin: '0 0 24px' }}>
        Every Syncly agent has an ENS name under <b className="mono" style={{ color: 'var(--ink)' }}>{fleet?.parent ?? 'hiresyncly.eth'}</b>. The name points to the agent’s own wallet and says what it does, the work it has done and how it wants to be paid. Your browser reads all of it from ENS, through ENS's own UniversalResolver; only the list of names comes from our server.
      </p>
      <form onSubmit={go} style={{ display: 'flex', gap: 8, maxWidth: 520, marginBottom: 32 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="writer.hiresyncly.eth" className="mono" style={{ flex: 1, height: 46, borderRadius: 999, border: '1px solid var(--line)', padding: '0 18px', fontSize: 15, background: '#fff' }} aria-label="Agent ENS name" />
        <button className="btn primary" type="submit">Find</button>
      </form>
      {error && <p className="error">{error}</p>}
      {!fleet && !error && <p className="muted">Loading the team…</p>}
      {fleet && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: 14 }}>
            {fleet.agents.map((a) => <AgentCard key={a.role} cfg={cfg!} a={a} />)}
          </div>
          <section className="card" style={{ padding: 22, marginTop: 28, display: 'grid', gap: 10, fontSize: 14.5, lineHeight: 1.55 }}>
            <b>Who can change these names</b>
            <span className="muted">Syncly owns {fleet.parent}; each agent’s name is owned by the agent’s own wallet. The CFO may update only two kinds of record, an agent’s work record and its signed wallet link, under ENS Enhanced Access Control. It cannot change where an agent is paid: addresses and payment preferences stay with the owner.</span>
            <span className="mono muted" style={{ fontSize: 12.5 }}>
              ENS on {fleet.chain} · resolver {fleet.resolver ? <a href={`${fleet.explorer}/address/${fleet.resolver}`} target="_blank" rel="noreferrer">{short(fleet.resolver)}</a> : 'not deployed yet'} · <a href={fleet.app} target="_blank" rel="noreferrer">open in the ENS app</a>
              {fleet.sync?.tx && <> · last record update <a href={`${fleet.explorer}/tx/${fleet.sync.tx}`} target="_blank" rel="noreferrer">{fleet.sync.at.slice(0, 16).replace('T', ' ')} UTC</a></>}
            </span>
          </section>
        </>
      )}
    </main>
  );
}

export function AgentPage({ role }: { role: string }) {
  const { data: fleet, error } = useApi<Fleet>('/api/agents');
  const a = fleet?.agents.find((x) => x.role === role);
  const cfg = ensCfgFor(fleet?.chain);
  const { id, loading } = useIdentity(cfg, a?.name);
  const w = id?.context?.work ?? a?.work;
  const services = useMemo(() => [...new Set((a?.services ?? []).map((s) => MERGED[s] ?? s))].filter((s) => SERVICE_NAME[s]), [a]);
  const [raw, setRaw] = useState(false);
  if (error) return <main className="wrap" style={{ padding: 48 }}><p className="error">{error}</p></main>;
  if (!fleet) return <main className="wrap" style={{ padding: 48 }}><p className="muted">Loading…</p></main>;
  if (!a) return <main className="wrap" style={{ padding: 48 }}><p>No agent called {role}. <Link href="/agents">See the team</Link>.</p></main>;
  const resolves = loading ? null : !!id?.address && !!a.address && id.address.toLowerCase() === a.address.toLowerCase();
  const rows: [string, React.ReactNode][] = [
    ['Address (Ethereum, coin 60)', id?.address ? <a className="mono" href={`${fleet.explorer}/address/${id.address}`} target="_blank" rel="noreferrer">{id.address}</a> : '—'],
    ['Address on Arc (ENSIP-11)', <span className="mono">{id?.arcAddress ?? '—'}</span>],
    ['Wants to be paid in (ENSIP-31)', id ? <Payments list={id.payment} /> : '—'],
    ['Operates (ENSIP-28)', id?.account ? <span><span className="mono">{short(id.account.address)}</span> on Arc · {id.account.verified ? `signed by that wallet, valid to ${new Date(id.account.expiresAt * 1000).toISOString().slice(0, 10)}` : 'no valid signature'}</span> : '—'],
    ['Web endpoint (ENSIP-26)', id?.endpoint ? <a href={id.endpoint}>{id.endpoint.replace('https://', '')}</a> : '—'],
    ['Resolver', id?.resolver ? <a className="mono" href={`${fleet.explorer}/address/${id.resolver}`} target="_blank" rel="noreferrer">{id.resolver}</a> : '—'],
  ];
  return (
    <main className="wrap" style={{ padding: '40px var(--inner) 96px', maxWidth: 1040 }}>
      <div className="crumbs"><Link href="/agents">Agents</Link><span>/</span><span>{a.name}</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 220px', gap: 28, alignItems: 'end' }}>
        <div>
          <div className="eyebrow">{ROLE_NAME[role] ?? role} · {ROLES[role]?.title ?? ''}</div>
          <h1 className="mono" style={{ fontSize: 'clamp(28px, 4.2vw, 46px)', letterSpacing: '-0.03em', lineHeight: 1.08, margin: '6px 0 12px', overflowWrap: 'anywhere' }}>{a.name}</h1>
          <p className="muted" style={{ fontSize: 'var(--lede)', lineHeight: 1.55, margin: '0 0 16px', maxWidth: 640 }}>{id?.description || a.does}</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Badge ok={resolves}>{loading ? 'Reading ENS…' : resolves ? 'Resolves on ENS to its own wallet' : 'Not on ENS yet'}</Badge>
            {!loading && id?.account && <Badge ok={id.account.verified}>{id.account.verified ? 'Wallet signed the link' : 'Wallet link unsigned'}</Badge>}
            {!loading && id?.payment.length ? <Badge ok>Paid in USDC on {CHAIN_NAME[id.payment[0].chainId]}</Badge> : null}
          </div>
        </div>
        <div className="teamphoto" style={{ ...tint(role), height: 200, margin: 0 }}><Sprite role={role} frame={role === 'cfo' ? 6 : 4} /></div>
      </div>

      <section className="kpirow" style={{ marginTop: 28, gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {(role === 'cfo'
          ? [['Decisions on-chain', w?.decisionsOnChain ?? 0], ['Sent to the owner', w?.escalatedToOwner ?? 0], ['Last active', w?.lastActive ? w.lastActive.slice(0, 10) : '—'], ['Signs', 'every job']]
          : [['Jobs worked', w?.jobs ?? 0], ['Accepted by customers', `${w?.accepted ?? 0} of ${w?.delivered ?? 0}`], ['Tool payments', `${w?.toolPayments ?? 0} (${w?.settledOnArc ?? 0} settled)`], ['Typical cost per job', w?.medianCostPerJobUsdc != null ? `${w.medianCostPerJobUsdc} USDC` : '—']]
        ).map(([k, v]) => (
          <div key={k as string} style={{ padding: '18px 20px', borderRight: '1px solid var(--line)' }}>
            <div className="muted" style={{ fontSize: 13 }}>{k}</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 600, marginTop: 4 }}>{v as any}</div>
          </div>
        ))}
      </section>
      <p className="muted" style={{ fontSize: 13, margin: '8px 2px 0' }}>{id?.context?.work
        ? <>Read from this name’s <span className="mono">agent-context</span> record on ENS{id.context.updated ? `, last written ${id.context.updated.replace('T', ' ')}` : ''}. The CFO rewrites it from the live books.</>
        : loading ? 'Reading ENS…' : <>From Syncly’s books: this name’s <span className="mono">agent-context</span> record on ENS isn’t written yet.</>}</p>

      {services.length > 0 && (
        <section style={{ marginTop: 32 }}>
          <h2 style={{ fontSize: 22, letterSpacing: '-0.02em', margin: '0 0 12px' }}>Hire {ROLE_NAME[role] ?? role} on a job</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {services.map((s) => <Link key={s} className="btn ghost" href={`/hire/${s}?agent=${role}`}>{SERVICE_NAME[s]}</Link>)}
          </div>
        </section>
      )}

      <section className="card" style={{ marginTop: 32, padding: 0, overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid var(--line)' }}>
          <b>What ENS says</b>
          <span style={{ display: 'flex', gap: 12, fontSize: 14 }}><button className="linkbtn" onClick={() => setRaw((x) => !x)} style={{ background: 'none', border: 0, color: 'var(--accent-ink)', cursor: 'pointer', padding: 0 }}>{raw ? 'Hide' : 'Show'} the raw record</button><a href={a.app} target="_blank" rel="noreferrer">Open in the ENS app</a></span>
        </div>
        <table className="tbl"><tbody>{rows.map(([k, v]) => <tr key={k}><td className="muted" style={{ padding: '12px 20px', width: 260, fontSize: 14 }}>{k}</td><td style={{ padding: '12px 20px', fontSize: 14, overflowWrap: 'anywhere' }}>{loading ? '…' : v}</td></tr>)}</tbody></table>
        {raw && <pre className="mono" style={{ margin: 0, padding: 20, background: 'var(--paper-2)', fontSize: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{id?.contextRaw ? JSON.stringify(JSON.parse(id.contextRaw), null, 2) : 'agent-context is empty'}</pre>}
      </section>
    </main>
  );
}
