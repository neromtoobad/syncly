// "Ask Syncly": the chat on every page. A customer asks a question or describes what they need; the Messenger
// answers from the live menu and the site's own docs, and when the job fits a service it hands back an order
// draft the order form opens with. Each reply is one small LLM call the Messenger pays for on Arc, like any tool
// the team buys, so the chat shows in the books as its own job per conversation.
//
// Guard rails: 20 messages an hour per visitor, 16 turns of history, 800 characters a message, and a daily
// budget (CHAT_DAY_USD, default 0.50 USDC). Past the budget it says so and points to email instead of paying.
// Every question and answer is kept for the owner in DATA_DIR/chat/<day>.jsonl.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { DATA_DIR, DRY, MODELS } from './config.ts';
import { Job } from './job.ts';
import { HOSTS, llm, parseJson } from './tools.ts';
import { CATALOG } from './services/index.ts';
import { bachsReady, nairaFor } from './naira.ts';
import { domainsOn } from './domains.ts';
import { DOMAIN_USD } from './domain-billing.ts';

export type ChatMsg = { role: 'user' | 'assistant'; content: string };
export type OrderDraft = { service: string; details: Record<string, string> };
export type ChatReply = { reply: string; chips: string[]; order: OrderDraft | null };

const DAY_USD = Number(process.env.CHAT_DAY_USD ?? 0.5);
const PER_HOUR = 20, MAX_TURNS = 16, MAX_CHARS = 800;
const POLICY = { budgetUsd: 0.5, allowHosts: [HOSTS.blockrun] };
const LIVE = () => CATALOG.filter((c) => c.live);
// Fields the order form can take from a chat. Anything else the model returns is dropped.
const DRAFT_FIELDS = ['name', 'kind', 'offer', 'city', 'area', 'whatsapp', 'phone', 'instagram', 'website', 'address', 'promote', 'price', 'notes'] as const;
const KINDS = ['food', 'beauty', 'creative', 'health', 'retail', 'professional', 'events', 'other'];

// ---------------------------------------------------------------- what the Messenger knows

const DOCS = join(dirname(fileURLToPath(import.meta.url)), '../../web/src/docs');
function doc(name: string): string {
  const f = join(DOCS, `${name}.md`);
  if (!existsSync(f)) return '';
  return readFileSync(f, 'utf8').replace(/^---[\s\S]*?---\s*/, '').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)').trim();
}
let docsCache: string | undefined;
const docs = () => (docsCache ??= ['faq', 'how-it-works', 'escrow'].map((d) => `### ${d}\n${doc(d)}`).join('\n\n'));

let naira: { at: number; text: string } | undefined;
async function nairaLine(): Promise<string> {
  if (!bachsReady()) return 'Paying in naira is not switched on right now: customers pay in USDC on Arc.';
  if (naira && Date.now() - naira.at < 3600_000) return naira.text;
  const n = await nairaFor(3).catch(() => null);
  const text = n ? `In naira a 3 USDC job is ₦${n.ngn.toLocaleString('en-NG')} today, by bank transfer or a Nigerian card through Bachs.` : 'Naira payments go through Bachs (bank transfer or a Nigerian card); the order page shows today\'s naira price.';
  naira = { at: Date.now(), text };
  return text;
}

async function systemPrompt(page: string): Promise<string> {
  const menu = LIVE().map((c) => `- ${c.name} (id "${c.id}", ${c.priceUsd} USDC, ready in about ${c.etaMin} min${c.id === 'website' ? ' plus checks' : ''}): ${c.tagline}\n  You get: ${c.youGet.slice(0, 5).join('; ')}`).join('\n');
  return `You are the Messenger at Syncly (hiresyncly.site), answering visitors in the chat box on the website. Syncly is a company of AI agents that do work for small businesses, mostly in Nigeria, and an AI CFO runs the money on Arc (Circle's stablecoin chain).

How to answer:
- Short and plain: 1–4 sentences, or a few short bullets. Everyday words, no jargon, no hype, no emoji. Write like a helpful shop assistant, not a brochure.
- Only state facts from the menu and the notes below. If you don't know, say so and suggest emailing hello@hiresyncly.site. Never invent prices, discounts, deadlines, features or results.
- Syncly does exactly the 5 services on the menu. If someone asks for something else, say plainly that Syncly doesn't do it and name the closest service only if it really fits.
- Never ask for or accept passwords, bank logins, card numbers or OTPs in the chat. Bank statements for Money Desk are uploaded on the order form, not pasted here.
- You can't see orders or payments. For an order's status, point to the job page link in their email.
- When the visitor has said what they need and one service fits, set "order" so they can continue to the order form with what they told you filled in. Ask at most one short question first if you don't know the business name or what it sells. Only fill details they actually said.

The menu (every job is 3 USDC; you pay only if you accept the work):
${menu}

Prices and payment: every service is 3 USDC, paid into an escrow contract on Arc, and released to Syncly only when the customer accepts (or after 48 hours of silence). One free revision; reject it and the money comes back plus a bond. ${await nairaLine()} A promo code from a business that uses Syncly makes the first job free.${domainsOn() ? ` A delivered website can go on the customer's own domain from its editor for ${DOMAIN_USD} USD a year, paid in naira.` : ''}

Notes from the site's docs:
${docs()}

The visitor is on the page: ${page || '/'}

Reply with JSON only, no other text:
{"reply": "your answer", "chips": ["up to 3 short follow-ups the visitor might tap, under 40 characters each"], "order": null or {"service": "one of ${LIVE().map((c) => c.id).join(', ')}", "details": {"name": "business name", "kind": "one of ${KINDS.join(', ')}", "offer": "what they sell, in their words", "city": "", "area": "", "whatsapp": "", "instagram": "", "website": "", "promote": "the product or offer to push, for ads", "notes": "anything else they asked for"}}}
Leave out any detail they didn't give.`;
}

// ---------------------------------------------------------------- limits, spend, the owner's log

const hits = new Map<string, number[]>();
function allowed(who: string): boolean {
  const now = Date.now(), recent = (hits.get(who) ?? []).filter((t) => now - t < 3600_000);
  if (recent.length >= PER_HOUR) return false;
  hits.set(who, [...recent, now]);
  return true;
}
const today = () => new Date().toISOString().slice(0, 10);
let spent = { day: today(), usd: 0 };
const spentToday = () => (spent.day === today() ? spent.usd : 0);
const addSpend = (usd: number) => { if (spent.day !== today()) spent = { day: today(), usd: 0 }; spent.usd += usd; };

// One Job per conversation (kept for a day in memory), so the books show what each chat cost.
const jobs = new Map<string, { job: Job; at: number }>();
function jobFor(conv: string): Job {
  for (const [k, v] of jobs) if (Date.now() - v.at > 86400_000) jobs.delete(k);
  const hit = jobs.get(conv);
  if (hit) { hit.at = Date.now(); return hit.job; }
  const job = new Job('chat', 'Ask Syncly chat', POLICY);
  job.status = 'delivered';
  jobs.set(conv, { job, at: Date.now() });
  return job;
}

function logTurn(row: Record<string, unknown>) {
  try {
    const dir = join(DATA_DIR, 'chat');
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, `${today()}.jsonl`), JSON.stringify({ at: new Date().toISOString(), ...row }) + '\n');
  } catch (e: any) { console.error('[chat] log', e?.message); }
}

/** The owner's view: one day's chats, newest conversation first. */
export function chatLog(day = today()): { day: string; spentUsd: number; turns: Record<string, unknown>[] } {
  const f = join(DATA_DIR, 'chat', `${/^\d{4}-\d{2}-\d{2}$/.test(day) ? day : today()}.jsonl`);
  const turns = existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : [];
  return { day, spentUsd: day === today() ? Math.round(spentToday() * 10000) / 10000 : 0, turns: turns.reverse() };
}

// ---------------------------------------------------------------- one turn

function clean(messages: unknown): ChatMsg[] {
  if (!Array.isArray(messages)) return [];
  return messages
    .filter((m: any) => (m?.role === 'user' || m?.role === 'assistant') && typeof m?.content === 'string' && m.content.trim())
    .map((m: any) => ({ role: m.role, content: String(m.content).trim().slice(0, MAX_CHARS) }))
    .slice(-MAX_TURNS);
}

function cleanDraft(o: any): OrderDraft | null {
  if (!o || typeof o !== 'object' || !LIVE().some((c) => c.id === o.service)) return null;
  const details: Record<string, string> = {};
  for (const k of DRAFT_FIELDS) {
    const v = o.details?.[k];
    if (typeof v === 'string' && v.trim()) details[k] = v.trim().slice(0, k === 'offer' || k === 'notes' ? 400 : 120);
  }
  if (details.kind && !KINDS.includes(details.kind)) delete details.kind;
  return { service: o.service, details };
}

const BUSY = 'The chat has answered a lot of questions today and is resting until tomorrow. Email hello@hiresyncly.site and a person will answer, or pick a service below to order straight away.';

export async function chat(input: { messages?: unknown; conv?: unknown; page?: unknown }, who: string): Promise<ChatReply> {
  const messages = clean(input.messages);
  if (!messages.length || messages.at(-1)!.role !== 'user') throw new Error('Type a question first.');
  if (!allowed(who)) throw new Error('That\'s a lot of messages in an hour. Try again a little later, or email hello@hiresyncly.site.');
  const conv = /^[a-z0-9]{8,32}$/i.test(String(input.conv ?? '')) ? String(input.conv) : `anon${createHash('sha256').update(who).digest('hex').slice(0, 12)}`;
  const page = String(input.page ?? '/').replace(/[^\w\-/.?=&]/g, '').slice(0, 120);
  const q = messages.at(-1)!.content;
  const visitor = createHash('sha256').update(`chat:${who}`).digest('hex').slice(0, 10);

  if (!DRY && spentToday() >= DAY_USD) {
    logTurn({ conv, visitor, page, q, a: '(daily chat budget reached)' });
    return { reply: BUSY, chips: [], order: null };
  }

  const job = jobFor(conv);
  const before = job.spentUsd();
  const raw = await llm(job, 'messenger', [{ role: 'system', content: await systemPrompt(page) }, ...messages], 'answer a visitor in the chat', {
    model: MODELS.fast, maxTokens: 700, json: true, maxUsd: 0.05,
    dry: () => JSON.stringify(dryAnswer(q)),
  });
  addSpend(job.spentUsd() - before);
  const out = parseJson<any>(raw, {});
  const reply = typeof out.reply === 'string' && out.reply.trim() ? out.reply.trim().slice(0, 1500) : 'Sorry, I lost my words there. Could you ask again?';
  const chips = (Array.isArray(out.chips) ? out.chips : []).filter((c: unknown) => typeof c === 'string' && c.trim()).map((c: string) => c.trim().slice(0, 48)).slice(0, 3);
  const order = cleanDraft(out.order);
  logTurn({ conv, visitor, page, q, a: reply, order: order?.service, usd: Math.round((job.spentUsd() - before) * 10000) / 10000 });
  return { reply, chips, order };
}

/** Demo mode: a canned answer shaped like the real one, so the widget can be tried without paying. */
function dryAnswer(q: string): ChatReply {
  if (/website|site/i.test(q)) return { reply: 'A Business Website is 3 USDC and is ready in a few minutes: your menu or prices, your photos, WhatsApp on every screen and a map. Tell me your business name and what you sell and I\'ll start the order for you.', chips: ['How do I pay in naira?', 'Can I edit it later?'], order: /called|name is|we sell|i sell/i.test(q) ? { service: 'website', details: { name: 'Mama Put Kitchen', kind: 'food', offer: 'Rice, stew and small chops', city: 'Lagos' } } : null };
  if (/naira|transfer|card/i.test(q)) return { reply: 'Yes. On the order page pick Pay in naira and pay by bank transfer or a Nigerian card through Bachs. You still only pay for work you accept.', chips: ['What can you do for me?'], order: null };
  return { reply: 'Syncly does 5 things for a business, each for 3 USDC: a website, content (photos, posts, flyers), an ad campaign with a promo video, finding customers, and a money check from your bank statement. What does your business need?', chips: ['I need a website', 'How do I pay in naira?', 'Help me find customers'], order: null };
}
