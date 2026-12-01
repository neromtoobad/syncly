'use client';
// "Ask Syncly": a chat button on every page. The Messenger answers from the menu and the docs (server/src/chat.ts),
// and when a visitor describes a job it offers to start the order with what they said already filled in.
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api, Avatar } from '@/lib.tsx';

type Draft = { service: string; details: Record<string, string> };
type Msg = { role: 'user' | 'assistant'; content: string; chips?: string[]; order?: Draft | null; error?: boolean };
type Saved = { conv: string; msgs: Msg[] };

const KEY = 'syncly:chat';
const STARTERS = ['What can Syncly do for me?', 'I need a website for my business', 'How do I pay in naira?'];
const HELLO: Msg = { role: 'assistant', content: 'Hi, I’m the Messenger. Ask me anything about Syncly, or tell me about your business and what you need, and I’ll start the order for you.', chips: STARTERS };
const NAMES: Record<string, string> = { website: 'Business Website', 'content-kit': 'Content Kit', 'ad-campaign': 'Ad Campaign', 'get-customers': 'Get Customers', 'money-desk': 'Money Desk' };
const FIELD: Record<string, string> = { name: 'Business', offer: 'Sells', city: 'City', area: 'Area', whatsapp: 'WhatsApp', instagram: 'Instagram', website: 'Website', promote: 'To promote', notes: 'Notes' };
const newConv = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36);

function load(): Saved {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s?.conv && Array.isArray(s.msgs)) return s; } catch {}
  return { conv: newConv(), msgs: [] };
}

export default function Chat() {
  const path = usePathname() ?? '/';
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<Saved>({ conv: '', msgs: [] });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { setState(load()); }, []);
  useEffect(() => { if (state.conv) try { localStorage.setItem(KEY, JSON.stringify({ conv: state.conv, msgs: state.msgs.slice(-30) })); } catch {} }, [state]);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' }); }, [state.msgs.length, busy, open]);
  useEffect(() => { if (open) setTimeout(() => box.current?.focus(), 60); }, [open]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);

  async function send(q: string) {
    q = q.trim();
    if (!q || busy) return;
    const msgs: Msg[] = [...state.msgs.filter((m) => !m.error), { role: 'user', content: q }];
    setState((s) => ({ ...s, msgs }));
    setText(''); setBusy(true);
    try {
      const r = await api<{ reply: string; chips: string[]; order: Draft | null }>('/api/chat', {
        method: 'POST',
        body: JSON.stringify({ conv: state.conv, page: path, messages: msgs.map(({ role, content }) => ({ role, content })) }),
      });
      setState((s) => ({ ...s, msgs: [...msgs, { role: 'assistant', content: r.reply, chips: r.chips, order: r.order }] }));
    } catch (e: any) {
      setState((s) => ({ ...s, msgs: [...msgs, { role: 'assistant', content: e.message, error: true }] }));
    } finally { setBusy(false); }
  }

  async function startOrder(d: Draft) {
    const { saveBusiness } = await import('@/views/BusinessForm.tsx');
    saveBusiness(d.details);
    setOpen(false);
    const to = `/hire/${d.service}`;
    if (path === to) window.location.reload(); else router.push(to);
  }

  const restart = () => { setState({ conv: newConv(), msgs: [] }); setText(''); };
  const shown = [HELLO, ...state.msgs];
  const last = shown[shown.length - 1];

  return (
    <>
      {!open && (
        <button type="button" className="chat__fab" onClick={() => setOpen(true)} aria-label="Ask Syncly a question">
          <Avatar role="messenger" /><span>Ask Syncly</span>
        </button>
      )}
      {open && (
        <section className="chat" role="dialog" aria-label="Ask Syncly">
          <header className="chat__head">
            <Avatar role="messenger" lg />
            <div><b>Ask Syncly</b><span>The Messenger answers. It’s an AI, so check anything important.</span></div>
            <button type="button" className="chat__x" onClick={() => setOpen(false)} aria-label="Close the chat">×</button>
          </header>
          <div className="chat__list" ref={list} aria-live="polite">
            {shown.map((m, i) => (
              <div key={i} className={`chat__row ${m.role}`}>
                <p className={`chat__bubble${m.error ? ' error' : ''}`}>{m.content}</p>
                {m.order && (
                  <div className="chat__order">
                    <span className="mono">Ready to order</span>
                    <b>{NAMES[m.order.service] ?? m.order.service} · 3 USDC</b>
                    {Object.keys(FIELD).some((k) => m.order!.details[k]) && (
                      <dl>{Object.entries(FIELD).filter(([k]) => m.order!.details[k]).map(([k, label]) => <div key={k}><dt>{label}</dt><dd>{m.order!.details[k]}</dd></div>)}</dl>
                    )}
                    <button type="button" className="btn primary sm" onClick={() => startOrder(m.order!)}>Continue to the order form →</button>
                    <span className="hint">You check everything and add photos there. Nothing is paid yet.</span>
                  </div>
                )}
                {m === last && !busy && m.chips?.length ? (
                  <div className="chat__chips">{m.chips.map((c) => <button key={c} type="button" onClick={() => send(c)}>{c}</button>)}</div>
                ) : null}
              </div>
            ))}
            {busy && <div className="chat__row assistant"><p className="chat__bubble typing" aria-label="The Messenger is typing"><i /><i /><i /></p></div>}
          </div>
          <form className="chat__form" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
            <textarea ref={box} rows={1} value={text} maxLength={800} placeholder="Ask a question or describe your business…"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(text); } }} />
            <button type="submit" className="chat__send" disabled={!text.trim() || busy} aria-label="Send">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </form>
          <footer className="chat__foot">
            {state.msgs.length > 0 ? <button type="button" onClick={restart}>Start over</button> : <span />}
            <a href="mailto:hello@hiresyncly.site">Talk to a person</a>
          </footer>
        </section>
      )}
    </>
  );
}
