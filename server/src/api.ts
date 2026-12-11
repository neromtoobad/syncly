// Syncly API: quotes, orders, live job progress (SSE), the public books.
//   PORT=8790 node src/api.ts          (OUTLAY_DRY=1 for demo mode: no money moves, clearly labelled)
import { createOnrampServerKit, KitError as OnrampKitError } from '@circle-fin/onramp-kit/server';
import { getAddress, isAddress, keccak256, toBytes } from 'viem';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { bodyLimit } from 'hono/body-limit';
import { serve } from '@hono/node-server';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createHash, timingSafeEqual } from 'node:crypto';
import { DATA_DIR, DRY } from './config.ts';
import { account, hasSeed } from './wallets.ts';
import { bus, type SynclyEvent } from './bus.ts';
import { CATALOG, findService } from './services/index.ts';
import { cleanDetails, detailsBrief, type BusinessDetails } from './details.ts';
import { hideContacts, hideContactsDeep, hideDetails, hideEventText } from './contacts.ts';
import { MAX_BYTES, allowUpload, readUpload, saveUpload } from './uploads.ts';
import { addPhoto, applyPatch, editLinkFor, editorView, previewHtml, publishPatch, rerenderAll, setDomain, slugForHost, sourceBySlug, sourceByToken, undoLast, type SiteSource } from './site/edit.ts';
import { checkDomain, domainsOn, dropDomain } from './domains.ts';
import { connectDomain, domainState, domainTick, payForDomain } from './domain-billing.ts';
import { registerCustomer, sealedView } from './walrus.ts';
import { PREVIEW, SITE_GONE, SITE_RIBBON, jobDir, previewFile, released, teaser, withdrawn } from './release.ts';
import { allowStatement, saveStatement, sweepStatements } from './statements.ts';
import { LINKS, chowdeckHours, readChowdeck, samePhone } from './site/links.ts';
import { FORMATS, countScan, posterHtml, posterTargets, scanStats, type PosterOpts } from './site/poster.ts';
import { renderPoster } from './browser.ts';
import { nairaDecide, nairaFollowUp, nairaQuote, nairaStatus, onBachsEvent, startNaira, verifyBachs } from './naira.ts';
import { autoAcceptDue, holdsDue, sendHeld, rerunHeld, createQuote, createSample, decide, isCustomer, saveOrder, NOT_CUSTOMER, publicBrief, sameSecret, redoOnTheHouse, escrowPending, getOrder, listOrders, noteForRevision, openEscrow, readJob, replay, resumeInterrupted, retry, start, syncEscrow, type Order } from './orders.ts';
import { cleanCode, creditsOf, issueCode, ownerOf, referralLeftUsd, referralReport, REFERRAL_WEEKLY_USD } from './referrals.ts';
import { escrowConfig, refreshBondFree } from './escrow.ts';
import { MODE as CFO_MODE, POLICY as CFO_POLICY, freshSnapshot, reclaimSurplus, startTreasury, teamShortfall, tick as cfoTick } from './cfo/treasury.ts';
import { decisions as cfoDecisions, verifyLog } from './cfo/log.ts';
import { tractionReport } from './traction.ts';
import { agentsView, agentView } from './ens/view.ts';
import { startEnsSync, syncEns } from './ens/sync.ts';
import { UNI_CHAIN, UNI_USDC, checkApproval, quote as uniQuote, swap as uniSwap, uniswapEnabled } from './uniswap.ts';
import { chat, chatLog } from './chat.ts';
import { approveBill, booksCsv, cancelDoc, confirmBusiness, createBill, createInvoice, desk, getDoc, payConfig, payTick, payWatchlist, publicDoc, registerBusiness, reportFor, syncPaid } from './pay.ts';
import { vendorPayees } from './payees.ts';
import { screeningStatus, startScreening } from './screen.ts';
import { books, beancount, team } from './books.ts';
import { resolveSettlements } from './settle.ts';
import { MAILER, MAIL_FROM, PUBLIC_URL, emailReferralCode, resend } from './mail.ts';

process.env.OUTLAY_QUIET ??= '1';

// First boot on a fresh volume (Railway): restore the live books from OUTLAY_BOOTSTRAP, a base64 gzip
// of { "orders/<id>.json" | "jobs/<job>/<file>": contents }. Skipped once any order exists.
function bootstrap() {
  const b64 = process.env.OUTLAY_BOOTSTRAP?.trim();
  if (!b64 || existsSync(join(DATA_DIR, 'orders'))) return;
  const files: Record<string, string> = JSON.parse(gunzipSync(Buffer.from(b64, 'base64')).toString('utf8'));
  let n = 0;
  for (const [rel, body] of Object.entries(files)) {
    if (!/^(orders|jobs\/job_\w+)\/[\w-]+\.(json|md|csv)$/.test(rel)) continue;
    mkdirSync(dirname(join(DATA_DIR, rel)), { recursive: true });
    writeFileSync(join(DATA_DIR, rel), body);
    n++;
  }
  console.log(`restored ${n} files into ${DATA_DIR}`);
}
bootstrap();

const app = new Hono();

// Nothing reads an unbounded body: uploads take up to 8 photos (12 MB each) or 6 statements (15 MB each); the
// webhook and every JSON call are small.
const MB = 1024 * 1024;
app.use('/api/*', (c, next) => bodyLimit({
  maxSize: c.req.path === '/api/uploads' ? 100 * MB : c.req.path === '/api/statements' ? 92 * MB : c.req.path.startsWith('/api/pay') ? 12 * MB : MB,
  onError: (c) => c.json({ error: 'That upload is too large.' }, 413),
})(c, next));

/** The visitor's address for rate limits. Railway's edge sets x-real-ip from the connection itself; the first
 *  x-forwarded-for entry is whatever the client sent, so it's only the fallback. */
const clientIp = (c: any): string => c.req.header('x-real-ip')?.trim() || c.req.header('x-forwarded-for')?.split(',')[0].trim() || 'local';

// The books are private. The owner's key (OUTLAY_OWNER_KEY, set in Railway) opens them, sent as x-owner-key.
const OWNER_KEY = process.env.OUTLAY_OWNER_KEY?.trim() ?? '';
function isOwner(c: any): boolean {
  const got = String(c.req.header('x-owner-key') ?? '');
  if (!got || OWNER_KEY.length < 8) return false;
  // compare digests, so neither the length nor the content of the key leaks through timing
  const h = (x: string) => createHash('sha256').update(x).digest();
  return timingSafeEqual(h(got), h(OWNER_KEY));
}
// Wrong owner keys are counted per address: after 10 in an hour, that address gets no answers for the hour.
const ownerMisses = new Map<string, number[]>();
const ownerLocked = (c: any) => (ownerMisses.get(clientIp(c)) ?? []).filter((t) => Date.now() - t < 3600_000).length >= 10;
const ownerMiss = (c: any) => { const k = clientIp(c); ownerMisses.set(k, [...(ownerMisses.get(k) ?? []).filter((t) => Date.now() - t < 3600_000), Date.now()]); };
// Everyone else sees the work, the sellers and the Arc transactions, never what a tool cost us.
const COST_KEYS = new Set(['usd', 'spentUsd', 'expectUsd', 'maxUsd', 'estCostUsd', 'expectedProfitUsd', 'budgetUsd', 'listedCostUsd']);
const COST_REASON = /tool cost|E\[profit\]|promo covers|promo left|promo budget/;
function scrub<T>(x: T): T {
  if (Array.isArray(x)) return x.map(scrub) as T;
  if (!x || typeof x !== 'object') return x;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x)) {
    if (COST_KEYS.has(k)) continue;
    out[k] = k === 'reasons' && Array.isArray(v) ? v.filter((r) => !COST_REASON.test(String(r))) : scrub(v);
  }
  return out as T;
}
const shown = <T>(c: any, x: T): T => (isOwner(c) ? x : scrub(x));

/** The treasury's public address proves which seed is loaded without revealing it. */
function treasury() {
  try { return hasSeed() ? account('treasury').address : null; } catch { return 'invalid seed'; }
}
app.get('/api/health', (c) => c.json({ ok: true, mode: DRY ? 'demo' : 'live', keys: DRY || hasSeed(), treasury: treasury(), mail: MAILER ?? 'off' }));
app.get('/api/services', (c) => c.json({ mode: DRY ? 'demo' : 'live', services: shown(c, CATALOG) }));
// The owner can send themselves a test email from the private books page.
app.post('/api/owner/test-email', async (c) => {
  if (!isOwner(c)) return c.json({ error: 'owner only' }, 401);
  const to = String((await c.req.json().catch(() => ({})))?.to ?? '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return c.json({ error: 'Enter a valid email address.' }, 400);
  if (MAILER !== 'resend') return c.json({ error: `Email goes through ${MAILER ?? 'nothing'} right now, not Resend: set RESEND_API_KEY in Railway.` }, 400);
  try {
    const r = await resend({ to, subject: 'Syncly test email', text: `This is a test from Syncly, sent from ${MAIL_FROM}. Deliveries reach customers the same way.`, html: `<p>This is a test from <b>Syncly</b>, sent from ${MAIL_FROM.replace(/</g, '&lt;')}.</p><p>Deliveries reach customers the same way.</p>` });
    return c.json({ ok: true, id: r.id });
  } catch (e: any) { return c.json({ error: e.message }, 502); }
});
app.get('/api/owner', (c) => {
  if (ownerLocked(c)) return c.json({ error: 'Too many wrong keys from here. Try again in an hour.' }, 429);
  if (isOwner(c)) return c.json({ ok: true });
  ownerMiss(c);
  return c.json({ error: 'That key doesn\'t open the books.' }, 401);
});
app.get('/api/escrow', (c) => c.json(escrowConfig()));
// The chat on every page (chat.ts): answers from the menu and the docs, and can hand back an order draft.
app.post('/api/chat', async (c) => {
  const b = await c.req.json().catch(() => ({}));
  try { return c.json(await chat(b, clientIp(c))); }
  catch (e: any) {
    const msg = String(e?.message ?? e);
    if (/Type a question|a lot of messages/.test(msg)) return c.json({ error: msg }, /a lot/.test(msg) ? 429 : 400);
    console.error('[chat]', msg);
    return c.json({ error: 'The chat couldn\'t answer just now. Try again in a minute, or email hello@hiresyncly.site.' }, 502);
  }
});
app.get('/api/chat/log', (c) => (isOwner(c) ? c.json(chatLog(c.req.query('day') ?? undefined)) : c.json({ error: 'owner only' }, 401)));
// Referrals: anyone can check a promo code (it names the business that shared it); the owner sees them all.
app.get('/api/referral/:code', (c) => {
  const code = cleanCode(c.req.param('code')), by = ownerOf(code);
  if (!by) return c.json({ error: `There's no promo code ${code}.` }, 404);
  const name = listOrders().filter((o) => o.email === by).map((o) => String((o.details as any)?.name ?? '')).find(Boolean) ?? null;
  return c.json({ code, from: name });
});
// A customer gets their own code by email (the page never shows it, so nobody can look up who our customers are).
const codeAsks = new Map<string, number[]>();
app.post('/api/referral/request', async (c) => {
  const email = String((await c.req.json().catch(() => ({})))?.email ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return c.json({ error: 'Enter the email you ordered with.' }, 400);
  const ip = clientIp(c), recent = (codeAsks.get(ip) ?? []).filter((t) => Date.now() - t < 3600_000);
  if (recent.length >= 5) return c.json({ error: 'Too many requests from here. Try again in an hour.' }, 429);
  codeAsks.set(ip, [...recent, Date.now()]);
  const code = issueCode(email);
  if (code) { try { await emailReferralCode(email, { ...creditsOf(email), code }); } catch (e: any) { console.error(`referral code email: ${e?.message ?? e}`); return c.json({ error: 'We couldn\'t send the email just now. Try again in a few minutes.' }, 502); } }
  return c.json({ ok: true });
});
app.get('/api/referrals', (c) => (isOwner(c) ? c.json({ weeklyUsd: REFERRAL_WEEKLY_USD, leftUsd: referralLeftUsd(), codes: referralReport() }) : c.json({ error: 'owner only' }, 401)));

app.post('/api/quote', async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const service = String(b.service ?? ''), email = String(b.email ?? ''), code = b.code ? String(b.code) : undefined;
  let brief = String(b.brief ?? '');
  let details: BusinessDetails | undefined;
  if (b.details) {
    try { details = cleanDetails(b.details, service); } catch (e: any) { return c.json({ error: e.message }, 400); }
    brief = `${detailsBrief(details, service)}${brief.trim() ? `\n\n${brief.trim()}` : ''}`;
  }
  if (brief.trim().length < 20 || brief.trim().split(/\s+/).length < 4) return c.json({ error: 'Tell us a bit more: at least a sentence.' }, 400);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return c.json({ error: 'A valid email is needed so we can deliver.' }, 400);
  try {
    const unfunded = await teamShortfall(service);
    if (unfunded) return c.json({ error: unfunded }, 409);
    return c.json(shown(c, createQuote({ service, brief, email, details, code })));
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

// The owner's sample for a prospect (orders.ts createSample): a business that hasn't ordered, shown what the team can
// do. The house pays the tools; it is never counted as a customer or a job. Same form and brief as a quote.
app.post('/api/samples', async (c) => {
  if (!isOwner(c)) return c.json({ error: 'owner only' }, 401);
  if (!DRY && !hasSeed()) return c.json({ error: 'The team is still clocking in. Try again in a few minutes.' }, 503);
  const b = await c.req.json().catch(() => ({} as any));
  const service = String(b.service ?? '');
  let brief = String(b.brief ?? ''), details: BusinessDetails | undefined;
  if (b.details) {
    try { details = cleanDetails(b.details, service); } catch (e: any) { return c.json({ error: e.message }, 400); }
    brief = `${detailsBrief(details, service)}${brief.trim() ? `\n\n${brief.trim()}` : ''}`;
  }
  if (brief.trim().length < 20) return c.json({ error: 'Tell us a bit more: at least a sentence.' }, 400);
  const who = String(b.for ?? details?.name ?? '').trim();
  if (!who) return c.json({ error: 'Name the business this sample is for.' }, 400);
  try {
    const unfunded = await teamShortfall(service);
    if (unfunded) return c.json({ error: unfunded }, 409);
    const o = createSample({ service, brief, details, for: who, email: String(b.email ?? 'samples@hiresyncly.site') });
    return c.json({ ...view(o.id, c), customerKey: o.customerKey });
  } catch (e: any) { return c.json({ error: e.message }, 400); }
});

// Photos and logos for an order: re-encoded on our server (which strips camera metadata) before storing.
app.post('/api/uploads', async (c) => {
  const who = clientIp(c);
  const body = await c.req.parseBody({ all: true }).catch(() => ({} as Record<string, unknown>));
  const files = ([] as unknown[]).concat(body.file ?? []).filter((f): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in (f as object)).slice(0, 8);
  if (!files.length) return c.json({ error: 'No image received.' }, 400);
  if (!allowUpload(who, files.length)) return c.json({ error: 'Too many uploads from here in the last hour. Try again later.' }, 429);
  const out = [];
  for (const f of files) {
    if (f.size > MAX_BYTES) return c.json({ error: `${f.name} is over 12 MB.` }, 400);
    try { out.push(await saveUpload(Buffer.from(await f.arrayBuffer()))); } catch (e: any) { return c.json({ error: `${f.name}: ${e.message}` }, 400); }
  }
  return c.json({ uploads: out });
});
// Bank statements for a Money Report: their own store, never served back (src/statements.ts). A password, if the
// bank set one, is used to read the PDF and then dropped with this request.
app.post('/api/statements', async (c) => {
  const who = clientIp(c);
  const body = await c.req.parseBody({ all: true }).catch(() => ({} as Record<string, unknown>));
  const files = ([] as unknown[]).concat(body.file ?? []).filter((f): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in (f as object)).slice(0, 6);
  const password = typeof body.password === 'string' && body.password.trim() ? body.password.trim().slice(0, 80) : undefined;
  if (!files.length) return c.json({ error: 'No file received.' }, 400);
  if (!allowStatement(who, files.length)) return c.json({ error: 'Too many files from here in the last hour. Try again later.' }, 429);
  const out = [];
  for (const f of files) {
    try { out.push({ ...(await saveStatement(Buffer.from(await f.arrayBuffer()), f.name, password)), name: f.name.slice(0, 80) }); } catch (e: any) { return c.json({ error: e.message }, 400); }
  }
  return c.json({ statements: out });
});

app.get('/api/uploads/:id', (c) => {
  const buf = readUpload(c.req.param('id'));
  if (!buf) return c.text('not found', 404);
  c.header('content-type', 'image/jpeg');
  c.header('cache-control', 'public, max-age=31536000, immutable');
  c.header('x-content-type-options', 'nosniff');
  return c.body(buf);
});

/** A private order (a Money Report) opens only with its key (from the customer's email) or the owner's key. */
/** The order key a request carries: in a header, or in the link from the customer's email (?k=). */
const keyOf = (c: any): string | undefined => c?.req.header('x-order-key') || c?.req.query('k') || undefined;
const unlocked = (o: { privateKey?: string }, c?: any) => !o.privateKey || (!!c && (isOwner(c) || sameSecret(keyOf(c), o.privateKey)));

/** Who gets the finished work in full (the text and the original files): the owner, or the customer once it's
 *  theirs (accepted, or a free job), with their order key. Everyone else, and the customer before they accept, gets
 *  the preview: a teaser of the text and watermarked media. Orders from before keys existed keep the old rule. */
const full = (o: Order, c?: any) => (!!c && isOwner(c)) || (released(o) && (!o.customerKey || sameSecret(keyOf(c), o.customerKey)));
const WHAT: Record<string, string> = { 'money-report': 'report', 'money-desk': 'report', 'get-found': 'report', 'get-customers': 'report', 'buy-smart': 'report', 'find-customers': 'list', 'ad-launch': 'campaign plan', 'ad-campaign': 'campaign plan' };

/** The public shape of an order: runs expanded, email masked, live job progress attached. A private order without
 *  its key shows only its progress: no brief, details, step notes, findings or files. Anyone but the owner and the
 *  customer on their keyed link sees contact details (emails, phone and WhatsApp numbers, account numbers) masked
 *  in the brief, the details and the notes (contacts.ts). */
// The escrow terms are JSON (specFor in orders.ts): masked field by field, so a number after an escaped newline is caught.
const hideSpec = (spec: string) => { try { const t = JSON.stringify(hideContactsDeep(JSON.parse(spec))); return t === JSON.stringify(JSON.parse(spec)) ? spec : t; } catch { return hideContacts(spec); } };
function view(id: string, c?: any) {
  const o = getOrder(id)!;
  const open = full(o, c);
  const boss = !!c && isOwner(c);
  // a held job is the owner's until they send it: the customer sees that it's in a final check, never the work
  const hidden = o.status === 'held' && !boss;
  const runs = o.runs.map((r) => readJob(r)).filter(Boolean)
    .map((r: any) => (boss ? r : { ...r, hold: undefined }))
    .map((r: any) => (hidden ? { ...r, deliverable: '', files: [], steps: r.steps?.map((x: any) => ({ ...x, note: '' })), qa: r.qa ? { verdict: r.qa.verdict, notes: '', model: r.qa.model } : r.qa } : open ? r : { ...r, deliverable: teaser(r.deliverable ?? '', WHAT[o.service] ?? 'work') }));
  const mask = (e: string) => e.replace(/^(.).*(@.*)$/, '$1•••$2');
  const details = o.details && (o.details as any).email && !(c && isOwner(c)) ? { ...o.details, email: mask(String((o.details as any).email)) } : o.details;
  // the customer's own promo code, once they have accepted work (only on their keyed link)
  const mineView = o.status === 'accepted' && !!c && (isOwner(c) || (!!o.customerKey && sameSecret(keyOf(c), o.customerKey)));
  const refer = mineView ? (() => { const code = issueCode(o.email); return code ? { ...creditsOf(o.email), code } : null; })() : null;
  const whole = { ...o, hold: boss ? o.hold : undefined, refer, privateKey: undefined, customerKey: undefined, keyed: !!o.customerKey, details, email: mask(o.email), runs, live: liveJobs.get(o.id) ?? null, team: [...(findService(o.service)?.team ?? [])], released: open, withdrawn: withdrawn(o), private: !!o.privateKey, unlocked: unlocked(o, c) };
  const own = boss || (!!c && !!o.customerKey && sameSecret(keyOf(c), o.customerKey));
  (whole as any).sealed = sealedView(o, own);
  const notes = (st: any[] | undefined) => st?.map((x) => ({ ...x, note: hideContacts(String(x.note ?? '')) }));
  const base = own ? whole : {
    ...whole, brief: hideContacts(o.brief), details: hideDetails(o.details),
    revisionNote: o.revisionNote && hideContacts(o.revisionNote), pendingNote: o.pendingNote && hideContacts(o.pendingNote), codeNote: o.codeNote && hideContacts(o.codeNote),
    decision: o.decision?.note ? { ...o.decision, note: hideContacts(o.decision.note) } : o.decision,
    naira: o.naira ? { ...o.naira, checkoutUrl: '' } : o.naira, // the Bachs checkout opens with the customer's email filled in
    runs: runs.map((r: any) => ({ ...r, brief: typeof r.brief === 'string' ? hideContacts(r.brief) : r.brief, steps: notes(r.steps), qa: r.qa?.notes ? { ...r.qa, notes: hideContacts(r.qa.notes) } : r.qa })),
    live: whole.live ? { ...whole.live, steps: notes(whole.live.steps as any[]) } : null,
    // the terms as hashed on Arc carry the brief; masked here, so the page says the hash is of the full text
    escrow: o.escrow ? (() => { const spec = hideSpec(o.escrow!.spec); return { ...o.escrow!, spec, specMasked: spec !== o.escrow!.spec }; })() : o.escrow,
  };
  if (unlocked(o, c)) return base;
  const quiet = (st: any[] = []) => st.map((x) => ({ ...x, note: '' }));
  return {
    ...base, brief: publicBrief(o), details: undefined, revisionNote: o.revisionNote === undefined ? undefined : '', pendingNote: undefined,
    decision: o.decision ? { ...o.decision, note: undefined } : o.decision,
    runs: runs.map((r: any) => ({ ...r, brief: publicBrief(o), deliverable: '', files: [], steps: quiet(r.steps), qa: r.qa ? { verdict: r.qa.verdict, notes: '', model: r.qa.model } : r.qa, error: r.error ? 'The job could not be finished.' : r.error })),
    live: base.live ? { ...base.live, steps: quiet(base.live.steps) } : null,
    escrow: o.escrow ? { ...o.escrow, spec: '' } : o.escrow,
  };
}

app.post('/api/orders/:id/start', async (c) => {
  const o = getOrder(c.req.param('id'));
  if (!o) return c.json({ error: 'not found' }, 404);
  if (!DRY && !hasSeed()) return c.json({ error: 'The team is still clocking in. Try again in a few minutes.' }, 503);
  const { mode } = await c.req.json().catch(() => ({ mode: 'promo' }));
  try {
    await start(o, mode === 'simulated' ? 'simulated' : 'promo');
    return c.json(shown(c, view(o.id, c)));
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

// Sealed delivery: the customer's browser registers the Sui key it made for this order (their order key proves who).
app.post('/api/orders/:id/sui', async (c) => {
  const o = getOrder(c.req.param('id'));
  if (!o) return c.json({ error: 'not found' }, 404);
  if (!isOwner(c) && !(o.customerKey && sameSecret(keyOf(c), o.customerKey))) return c.json({ error: NOT_CUSTOMER }, 403);
  const { address } = await c.req.json().catch(() => ({}));
  try { await registerCustomer(o.id, String(address ?? '')); return c.json(shown(c, view(o.id, c))); }
  catch (e: any) { return c.json({ error: e.message }, 400); }
});

// Paid jobs: the CFO opens the escrow for the customer's wallet; the browser then approves and funds it.
app.post('/api/orders/:id/escrow', async (c) => {
  const o = getOrder(c.req.param('id'));
  if (!o) return c.json({ error: 'not found' }, 404);
  if (!DRY && !hasSeed()) return c.json({ error: 'The team is still clocking in. Try again in a few minutes.' }, 503);
  const { customer } = await c.req.json().catch(() => ({}));
  try {
    await openEscrow(o.id, String(customer ?? ''));
    return c.json(shown(c, view(o.id, c)));
  } catch (e: any) {
    console.error(`escrow open ${o.id}: ${e.shortMessage ?? e.message}`);
    return c.json({ error: e.shortMessage ?? e.message }, 400);
  }
});

// Pay in naira (naira.ts): Bachs collects the naira, NairaDesk funds the escrow from the USDC float on Arc.
app.get('/api/naira', async (c) => c.json(await nairaStatus().catch((e) => ({ enabled: false, error: String(e?.message ?? e) }))));
app.get('/api/orders/:id/naira', async (c) => {
  const o = getOrder(c.req.param('id'));
  if (!o) return c.json({ error: 'not found' }, 404);
  return c.json(await nairaQuote(o).catch((e) => ({ enabled: false, why: String(e?.message ?? e) })));
});
app.post('/api/orders/:id/naira', async (c) => {
  if (!payAllowed(c, 10)) return c.json({ error: 'Too many requests from here in the last hour. Try again later.' }, 429);
  if (!DRY && !hasSeed()) return c.json({ error: 'The team is still clocking in. Try again in a few minutes.' }, 503);
  try { return c.json(await startNaira(c.req.param('id'))); } catch (e: any) {
    console.error(`naira start ${c.req.param('id')}: ${e.shortMessage ?? e.message}`);
    return c.json({ error: e.shortMessage ?? e.message }, 400);
  }
});
app.post('/api/orders/:id/naira-decide', async (c) => {
  if (!payAllowed(c, 10)) return c.json({ error: 'Too many requests from here in the last hour. Try again later.' }, 429);
  const b = await c.req.json().catch(() => ({} as any));
  const action = ['accept', 'revise', 'reject'].includes(b.action) ? b.action : null;
  if (!action) return c.json({ error: 'Choose accept, revise or reject.' }, 400);
  try { await nairaDecide(c.req.param('id'), { key: keyOf(c), email: b.email ? String(b.email) : undefined }, action, b.note ? String(b.note) : undefined); return c.json(shown(c, view(c.req.param('id'), c))); } catch (e: any) {
    return c.json({ error: e.shortMessage ?? e.message }, 400);
  }
});
// Bachs → us. The signature is checked against the raw body; a failure answers 500 so Bachs retries (handling is idempotent).
app.post('/api/bachs/webhook', async (c) => {
  const raw = await c.req.text();
  if (!verifyBachs(raw, (h) => c.req.header(h))) return c.json({ error: 'bad signature' }, 401);
  let ev: any;
  try { ev = JSON.parse(raw); } catch { return c.json({ error: 'bad json' }, 400); }
  try { const out = await onBachsEvent(ev); console.log(`bachs ${ev.type} ${ev.id}: ${out}`); return c.json({ ok: true, out }); } catch (e: any) {
    console.error(`bachs ${ev?.type} ${ev?.id}: ${e.shortMessage ?? e.message}`);
    return c.json({ error: 'not handled' }, 500);
  }
});

// After the customer's wallet acts on the escrow (fund, accept, revise, reject), read the chain and follow it.
// A revision note is sent first, with the email on the order, because the chain only records the request.
app.post('/api/orders/:id/sync', async (c) => {
  const o = getOrder(c.req.param('id'));
  if (!o?.escrow) return c.json({ error: 'not found' }, 404);
  const { tx, note, email } = await c.req.json().catch(() => ({}));
  try {
    if (note) noteForRevision(o, { key: keyOf(c), email: email ? String(email) : undefined }, String(note));
    await syncEscrow(o.id, tx ? String(tx) : undefined);
    return c.json(shown(c, view(o.id, c)));
  } catch (e: any) {
    return c.json({ error: e.shortMessage ?? e.message }, 400);
  }
});

app.post('/api/orders/:id/redo', async (c) => {
  if (!isOwner(c)) return c.json({ error: 'owner only' }, 401);
  const o = getOrder(c.req.param('id'));
  if (!o) return c.json({ error: 'No order with that ID.' }, 404);
  if (!DRY && !hasSeed()) return c.json({ error: 'The team is still clocking in. Try again in a few minutes.' }, 503);
  const { fix } = await c.req.json().catch(() => ({}));
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined);
  // the new job's key goes back to the owner, who opens it with the key so its media plays
  try { const n = redoOnTheHouse(o, { name: str(fix?.name, 80), instagram: str(fix?.instagram, 40), website: str(fix?.website, 200) }); return c.json({ ...shown(c, view(n.id, c)), customerKey: n.customerKey }); } catch (e: any) { return c.json({ error: e.message }, 400); }
});

// A held job (the reviewer still saw a problem after the fix rounds): the owner sends it as it is, or runs it again.
app.post('/api/orders/:id/hold/:action', async (c) => {
  if (!isOwner(c)) return c.json({ error: 'owner only' }, 401);
  const o = getOrder(c.req.param('id'));
  if (!o) return c.json({ error: 'No order with that ID.' }, 404);
  const action = c.req.param('action');
  if (action === 'rerun' && !DRY && !hasSeed()) return c.json({ error: 'The team is still clocking in. Try again in a few minutes.' }, 503);
  try {
    if (action === 'send') await sendHeld(o, 'owner');
    else if (action === 'rerun') rerunHeld(o);
    else return c.json({ error: 'send or rerun' }, 400);
    return c.json(shown(c, view(o.id, c)));
  } catch (e: any) { return c.json({ error: e.message }, 400); }
});

// The owner looks up a website order's private editor link, to send a customer who lost the delivery email.
app.get('/api/orders/:id/edit-link', (c) => {
  if (!isOwner(c)) return c.json({ error: 'owner only' }, 401);
  const o = getOrder(c.req.param('id'));
  if (!o) return c.json({ error: 'No order with that ID.' }, 404);
  if (o.service !== 'website') return c.json({ error: 'That order is not a website.' }, 400);
  const link = editLinkFor(o.id, PUBLIC_URL);
  return link ? c.json({ link }) : c.json({ error: 'No site was built for that order yet.' }, 404);
});

app.post('/api/orders/:id/retry', async (c) => {
  const o = getOrder(c.req.param('id'));
  if (!o) return c.json({ error: 'not found' }, 404);
  const { email } = await c.req.json().catch(() => ({}));
  if (!isCustomer(o, { key: keyOf(c), email: email ? String(email) : undefined })) return c.json({ error: NOT_CUSTOMER }, 403);
  try {
    retry(o);
    return c.json(shown(c, view(o.id, c)));
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

// Before a revision, the customer can add their logo and photos (uploaded via /api/uploads): they go into the order's
// details, so the re-run (simulated, escrow or naira) uses them like any order-form upload.
app.post('/api/orders/:id/additions', async (c) => {
  const o = getOrder(c.req.param('id'));
  if (!o) return c.json({ error: 'not found' }, 404);
  const { logo, photos, email } = await c.req.json().catch(() => ({}));
  if (!isCustomer(o, { key: keyOf(c), email: email ? String(email) : undefined })) return c.json({ error: NOT_CUSTOMER }, 403);
  if (o.status !== 'delivered' || o.revisionNote !== undefined) return c.json({ error: 'You can add files before asking for your revision.' }, 400);
  const ok = (id: unknown) => typeof id === 'string' && /^up_[a-f0-9]{8,40}$/.test(id) && !!readUpload(id);
  const d = (o.details ??= {} as BusinessDetails);
  if (logo !== undefined) { if (!ok(logo)) return c.json({ error: 'That logo upload was not found.' }, 400); d.logo = logo; }
  if (Array.isArray(photos)) { const add = photos.filter(ok).slice(0, 6); d.photos = [...new Set([...add, ...(d.photos ?? [])])].slice(0, 6); }
  saveOrder(o);
  return c.json({ logo: !!d.logo, photos: d.photos?.length ?? 0 });
});

app.post('/api/orders/:id/:action{accept|reject|revise}', async (c) => {
  const o = getOrder(c.req.param('id'));
  if (!o) return c.json({ error: 'not found' }, 404);
  const { note, email } = await c.req.json().catch(() => ({}));
  // Only the customer decides: their order key (in their job link and emails); older orders, the email on them.
  if (!isCustomer(o, { key: keyOf(c), email: email ? String(email) : undefined })) return c.json({ error: NOT_CUSTOMER }, 403);
  try {
    decide(o, c.req.param('action') as 'accept' | 'reject' | 'revise', note);
    return c.json(shown(c, view(o.id, c)));
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

app.get('/api/orders/:id', (c) => {
  const o = getOrder(c.req.param('id'));
  if (!o) return c.json({ error: 'not found' }, 404);
  return c.json(shown(c, view(o.id, c)));
});

const MEDIA: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', svg: 'image/svg+xml', zip: 'application/zip', pdf: 'application/pdf', html: 'text/plain; charset=utf-8' };
app.get('/api/orders/:id/files/:name', async (c) => {
  const o = getOrder(c.req.param('id'));
  const name = c.req.param('name');
  if (!o || !/^[a-z0-9._-]+$/i.test(name)) return c.text('not found', 404);
  if (name === 'job.json' && !isOwner(c)) return c.text('not found', 404); // the job record holds our costs
  if (!unlocked(o, c)) return c.text('not found', 404); // a private report's files open only with its key
  if (o.status === 'held' && !isOwner(c)) return c.text('not found', 404); // held for the owner's look: nothing out yet
  // Until the customer accepts, a paid job's media is served as watermarked previews and nothing else downloads.
  let f: string | undefined;
  if (name.startsWith(PREVIEW)) {
    // A preview plays on the job page and nowhere else: browsers say where a request is for, and a preview only
    // answers a video, picture or audio element (not a download, a new tab or the player's save menu).
    const dest = c.req.header('sec-fetch-dest');
    if (dest && !['video', 'audio', 'image'].includes(dest)) return c.text('Previews play on the job page. The file is yours to download once you accept the work.', 403);
    const base = name.slice(PREVIEW.length), dir = jobDir(o);
    const orig = dir && readdirSync(dir).find((x) => x === base || x.replace(/\.(png|jpe?g|webp)$/i, '.jpg') === base);
    try { f = orig ? await previewFile(o, orig) : undefined; } catch (e: any) { console.error(`preview ${o.id}/${base}: ${e?.message ?? e}`); return c.text('The preview is not ready. Try again in a minute.', 503); }
  } else {
    if (!full(o, c)) return c.text(withdrawn(o) ? 'This work was not kept, so its files are gone.' : released(o) ? "These files belong to the customer who ordered them: open the job from the link in your Syncly email." : 'Preview only: the full-quality file unlocks when you accept the work.', 403);
    const dir = jobDir(o);
    f = dir && join(dir, name);
  }
  if (!f || !existsSync(f)) return c.text('not found', 404);
  const ext = f.split('.').pop()!.toLowerCase();
  const media = MEDIA[ext];
  c.header('content-type', media ?? (ext === 'csv' ? 'text/csv' : 'text/markdown'));
  // Pictures and video open in the browser; data files download.
  c.header('content-disposition', `${media && ext !== 'pdf' && (c.req.query('download') === undefined || name.startsWith(PREVIEW)) ? 'inline' : 'attachment'}; filename="${o.id}-${name}"`); // a PDF can't open inside the sandbox
  if (media) c.header('cache-control', name.startsWith(PREVIEW) ? 'private, max-age=600' : 'private, max-age=86400');
  // Generated files never run as our site: no scripts, no same-origin access.
  c.header('content-security-policy', "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'");
  c.header('x-content-type-options', 'nosniff');
  // video and audio stream in ranges: iPhone Safari won't play a video whose server can't answer a range request
  const body = readFileSync(f);
  if (media) c.header('accept-ranges', 'bytes');
  const range = media && c.req.header('range')?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    const size = body.length;
    let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    let end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) { c.header('content-range', `bytes */${size}`); return c.body(null, 416); }
    c.header('content-range', `bytes ${start}-${end}/${size}`);
    c.header('content-length', String(end - start + 1));
    return c.body(body.subarray(start, end + 1), 206);
  }
  return c.body(body);
});

// Customer sites built by the web designer: static files, isolated from our own origin by a CSP sandbox.
const SITE_MIME: Record<string, string> = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', txt: 'text/plain', xml: 'application/xml' };
// A hand-finished file in server/sites/<slug>/ wins over what the designer generated; the rest still comes from the volume.
const SITE_FINISHED = fileURLToPath(new URL('../sites/', import.meta.url));
/** One file of a customer site. `base` is where the site lives on this host: /s/<slug>/ on ours, / on the owner's own domain. */
const serveSite = (c: any, slug: string, file: string, base: string) => {
  if (!/^[a-z0-9-]{3,60}$/.test(slug) || !/^[a-z0-9._-]{1,80}$/i.test(file)) return c.text('not found', 404);
  const own = join(SITE_FINISHED, slug, file);
  const f = existsSync(own) ? own : join(DATA_DIR, 'sites', slug, file);
  if (!existsSync(f)) return c.text('not found', 404);
  // A site built on a paid job wears a preview ribbon until it's accepted, and comes down if it's rejected or refunded.
  const so = existsSync(own) ? undefined : sourceBySlug(slug)?.orderId, order = so ? getOrder(so) : undefined;
  if (order && withdrawn(order)) return c.html(SITE_GONE, 410);
  const ribbon = !!order && !released(order) && file === 'index.html';
  c.header('content-type', SITE_MIME[file.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream');
  c.header('content-security-policy', "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox; default-src * data: blob: 'unsafe-inline'");
  c.header('x-content-type-options', 'nosniff');
  c.header('cache-control', 'public, max-age=300');
  // Relative asset paths must resolve under the site whether or not the URL has a trailing slash.
  if (file === 'index.html' && c.req.query('src') === 'qr') countScan(slug); // a scan of the shop's QR poster
  if (ribbon) c.header('cache-control', 'no-store');
  if (f.endsWith('.html')) return c.body(readFileSync(f, 'utf8').replace(/<head([^>]*)>/i, `<head$1><base href="${base}">`).replace(/<\/body>/i, ribbon ? `${SITE_RIBBON}</body>` : '</body>'));
  return c.body(readFileSync(f));
};
const site = (c: any) => { const slug = c.req.param('slug'); return serveSite(c, slug, c.req.param('file') || 'index.html', `/s/${slug}/`); };
app.get('/s/:slug', site);
app.get('/s/:slug/', site);
app.get('/s/:slug/:file', site);
// A site on its owner's domain: Next's proxy (web/src/proxy.ts) sends every request for a host that isn't ours here.
const NOT_CONNECTED = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not connected yet</title><body style="font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.25rem;color:#1d2321"><h1 style="font-size:1.4rem">This domain isn’t connected to a site yet</h1><p>If it’s yours, open your site editor from your Syncly delivery email and connect it under “Your domain”.</p><p><a href="https://hiresyncly.site" style="color:#17473b">hiresyncly.site</a></p></body>`;
const hostSite = (c: any) => {
  const host = String(c.req.param('host') ?? '').toLowerCase(), slug = slugForHost(host);
  if (!slug) return c.html(NOT_CONNECTED, 404);
  return serveSite(c, slug, c.req.param('file') || 'index.html', '/');
};
app.get('/h/:host', hostSite);
app.get('/h/:host/', hostSite);
app.get('/h/:host/:file', hostSite);

// The owner's site editor, behind the private link in their delivery email: edit the facts (prices, hours, menu,
// ordering and payment links, bank details) and the look, preview, publish, undo. Pages are re-rendered by the engine.
const editHits = new Map<string, number[]>();
const editAllowed = (c: any, kind: string, max: number) => {
  const who = `${kind}:${clientIp(c)}`, now = Date.now();
  const hits = (editHits.get(who) ?? []).filter((t) => now - t < 3600_000);
  if (hits.length >= max) return false;
  editHits.set(who, [...hits, now]);
  return true;
};
const editable = (c: any) => {
  const src = sourceByToken(c.req.param('token'));
  if (!src) return c.json({ error: 'This edit link is not valid. Use the link in your delivery email.' }, 404) as Response;
  if (existsSync(join(SITE_FINISHED, src.slug, 'index.html'))) return c.json({ error: 'This site was finished by hand, so it can only be changed by asking us. Reply to your delivery email.' }, 409) as Response;
  return src;
};
app.get('/api/site-edit/:token', (c) => {
  if (!editAllowed(c, 'get', 120)) return c.json({ error: 'Too many requests from here in the last hour. Try again later.' }, 429);
  const src = editable(c);
  return src instanceof Response ? src : c.json({ ...editorView(src), scans: scanStats(src.slug), integrations: Object.entries(LINKS).map(([id, d]) => ({ id, label: d.label, group: d.group, hint: d.hint })) });
});
app.post('/api/site-edit/:token/preview', async (c) => {
  if (!editAllowed(c, 'preview', 600)) return c.json({ error: 'Too many previews from here in the last hour. Try again later.' }, 429);
  const src = editable(c);
  if (src instanceof Response) return src;
  try { const patch = await c.req.json(); return c.json({ html: previewHtml(src, patch), notes: applyPatch(src, patch).notes }); } catch (e) { return fail(c, e); }
});
app.post('/api/site-edit/:token/publish', async (c) => {
  if (!editAllowed(c, 'publish', 40)) return c.json({ error: 'Too many changes from here in the last hour. Try again later.' }, 429);
  const src = editable(c);
  if (src instanceof Response) return src;
  try { const next = publishPatch(src, await c.req.json()); return c.json(editorView(next)); } catch (e) { return fail(c, e); }
});
app.post('/api/site-edit/:token/undo', (c) => {
  if (!editAllowed(c, 'publish', 40)) return c.json({ error: 'Too many changes from here in the last hour. Try again later.' }, 429);
  const src = editable(c);
  if (src instanceof Response) return src;
  try { return c.json(editorView(undoLast(src))); } catch (e) { return fail(c, e); }
});
// The owner's own domain ($50 a year, domain-billing.ts): pay for the year, connect or change the domain, check on
// it, remove it. Only for accepted sites, so a preview with its ribbon never goes out on someone's domain.
const domainReady = (src: SiteSource) => { const o = src.orderId ? getOrder(src.orderId) : undefined; return !o || released(o); };
app.get('/api/site-edit/:token/domain', async (c) => {
  if (!editAllowed(c, 'domain-check', 240)) return c.json({ error: 'Too many checks from here in the last hour. Try again later.' }, 429);
  let src = editable(c);
  if (src instanceof Response) return src;
  if (src.domain?.status === 'pending' && domainsOn()) src = setDomain(src, await checkDomain(src.domain).catch(() => src.domain!));
  return c.json(await domainState(src, domainReady(src)));
});
app.post('/api/site-edit/:token/domain/pay', async (c) => {
  if (!editAllowed(c, 'domain', 20)) return c.json({ error: 'Too many tries from here in the last hour. Try again later.' }, 429);
  const src = editable(c);
  if (src instanceof Response) return src;
  if (!domainReady(src)) return c.json({ error: 'Accept your site on your order page first. Then you can put it on your own domain.' }, 409);
  const b = await c.req.json().catch(() => ({} as any));
  try { return c.json(await payForDomain(src, b.domain ? String(b.domain) : undefined)); } catch (e) { return fail(c, e); }
});
app.post('/api/site-edit/:token/domain', async (c) => {
  if (!editAllowed(c, 'domain', 20)) return c.json({ error: 'Too many tries from here in the last hour. Try again later.' }, 429);
  const src = editable(c);
  if (src instanceof Response) return src;
  const b = await c.req.json().catch(() => ({} as any));
  try { const next = await connectDomain(src, String(b.domain ?? '')); return c.json(await domainState(next, true)); } catch (e) { return fail(c, e); }
});
app.delete('/api/site-edit/:token/domain', async (c) => {
  if (!editAllowed(c, 'domain', 20)) return c.json({ error: 'Too many tries from here in the last hour. Try again later.' }, 429);
  const src = editable(c);
  if (src instanceof Response) return src;
  try {
    if (src.domain) { await dropDomain(src.domain); console.log(`[domains] ${src.slug} removed ${src.domain.host}`); }
    return c.json(await domainState(setDomain(src, undefined), domainReady(src)));
  } catch (e) { return fail(c, e); }
});
app.post('/api/site-edit/:token/photo', async (c) => {
  if (!editAllowed(c, 'photo', 30)) return c.json({ error: 'Too many photos from here in the last hour. Try again later.' }, 429);
  const src = editable(c);
  if (src instanceof Response) return src;
  const b = await c.req.json().catch(() => ({} as any));
  try { const p = await addPhoto(src, String(b.upload ?? ''), b.caption); return c.json({ id: p.id, file: p.file, subject: p.subject }); } catch (e) { return fail(c, e); }
});
// Bring a Chowdeck store's menu and hours into the editor (the owner still reviews and publishes). When the store's
// phone differs from the site's, the editor asks before importing, so a wrong link doesn't fill the site with another menu.
app.post('/api/site-edit/:token/chowdeck', async (c) => {
  if (!editAllowed(c, 'chowdeck', 12)) return c.json({ error: 'Too many imports from here in the last hour. Try again later.' }, 429);
  const src = editable(c);
  if (src instanceof Response) return src;
  const b = await c.req.json().catch(() => ({} as any));
  try {
    const store = await readChowdeck(String(b.url ?? ''));
    const phones = [src.facts.phone, src.facts.whatsapp, b.phone].filter(Boolean) as string[];
    const matches = !store.phone || phones.some((p) => samePhone(p, store.phone));
    return c.json({ url: store.url, name: store.name, phone: store.phone, phoneMatches: matches, items: store.items, hoursText: chowdeckHours(store) });
  } catch (e) { return fail(c, e); }
});
// QR posters for the shop (site/poster.ts): a preview page, and the print PDF or PNG from our headless Chrome.
// Unpublished edits in the editor ride along as `patch`, so the poster matches what the owner sees.
const posterSite = (src: SiteSource, b: any) => { if (!b?.patch) return src; const { plan, facts } = applyPatch(src, b.patch); return { ...src, plan, facts }; };
app.post('/api/site-edit/:token/poster', async (c) => {
  if (!editAllowed(c, 'poster', 400)) return c.json({ error: 'Too many previews from here in the last hour. Try again later.' }, 429);
  const src = editable(c);
  if (src instanceof Response) return src;
  const b = await c.req.json().catch(() => ({} as any));
  try {
    const site = posterSite(src, b), p = await posterHtml(site, b as PosterOpts, true);
    return c.json({ html: p.html, format: p.format, target: p.target, targets: posterTargets(site).map(({ id, label, headline, sub }) => ({ id, label, headline, sub })), formats: Object.entries(FORMATS).map(([id, f]) => ({ id, label: f.label, print: f.print })), scans: scanStats(src.slug) });
  } catch (e) { return fail(c, e); }
});
app.post('/api/site-edit/:token/poster/file', async (c) => {
  if (!editAllowed(c, 'poster-file', 20)) return c.json({ error: 'Too many downloads from here in the last hour. Try again later.' }, 429);
  const src = editable(c);
  if (src instanceof Response) return src;
  const b = await c.req.json().catch(() => ({} as any));
  try {
    const kind = b.kind === 'png' ? 'png' : 'pdf';
    const p = await posterHtml(posterSite(src, b), b as PosterOpts);
    const buf = await renderPoster(p.html, p.w, p.h, kind, p.format === 'status' ? 1 : 3);
    c.header('content-type', kind === 'pdf' ? 'application/pdf' : 'image/png');
    c.header('content-disposition', `attachment; filename="${src.slug}-qr-${p.format}.${kind}"`);
    return c.body(new Uint8Array(buf));
  } catch (e) { return fail(c, e); }
});

// ---------------------------------------------------------------- Syncly Pay: a business's invoices and bills, booked on Arc
const payHits = new Map<string, number[]>();
const payAllowed = (c: any, max = 12) => {
  const who = clientIp(c), now = Date.now();
  const hits = (payHits.get(who) ?? []).filter((t) => now - t < 3600_000);
  if (hits.length >= max) return false;
  payHits.set(who, [...hits, now]);
  return true;
};
const fail = (c: any, e: any, code = 400) => c.json({ error: String(e?.message ?? e).split('\n')[0] }, code);
app.get('/api/pay/config', (c) => c.json(payConfig()));

// Arc Onramp (Circle's Onramp Kit; Transak processes the payment): buy USDC on Arc with Apple Pay, Google Pay,
// a debit card or a bank transfer, for eligible users in the US, UK and EU for now. The API key stays here; the
// browser gets a short-lived session that can only deliver USDC on Arc to the wallet it was minted for.
const onramp = process.env.ONRAMP_API_KEY?.trim() ? createOnrampServerKit({ apiKey: process.env.ONRAMP_API_KEY.trim(), referrerDomain: process.env.ONRAMP_REFERRER_DOMAIN?.trim() || 'hiresyncly.site' }) : null;
app.get('/api/onramp/config', (c) => c.json({ enabled: !!onramp, regions: 'US, UK and EU', methods: ['Apple Pay', 'Google Pay', 'Debit card', 'Bank transfer'] }));
app.post('/api/onramp/sessions', async (c) => {
  if (!onramp) return c.json({ error: 'Buying with a card is not switched on yet.' }, 503);
  if (!payAllowed(c, 10)) return c.json({ error: 'Too many requests from here in the last hour. Try again later.' }, 429);
  const body = await c.req.json().catch(() => ({} as any));
  const to = String(body?.destinationAddress ?? '');
  if (!isAddress(to)) return c.json({ error: 'Connect your wallet first, so the USDC knows where to go.' }, 400);
  try {
    const session = await onramp.createSession({
      appUserId: 'w_' + keccak256(toBytes(to.toLowerCase())).slice(2, 26), // stable per wallet, no personal data
      destinationAddress: getAddress(to), destinationChain: 'Arc',
      assets: { pairs: [{ token: 'USDC', chain: 'arc' }] },
      metadata: { app: 'syncly', page: String(body?.page ?? '').slice(0, 40) },
    });
    return c.json(session);
  } catch (e: any) {
    const status = e instanceof OnrampKitError ? ({ INPUT: 400, RATE_LIMIT: 429, NETWORK: 504, SERVICE: 502, RPC: 502 } as Record<string, number>)[e.type] ?? 500 : 500;
    console.error(`onramp session: ${e?.message ?? e}`);
    return c.json({ error: status === 400 ? 'The card checkout could not start for this wallet.' : 'The card checkout is unavailable right now. Try again in a minute.' }, status as any);
  }
});
app.post('/api/pay/invoices', async (c) => {
  if (!payAllowed(c)) return c.json({ error: 'Too many invoices from here in the last hour. Try again later.' }, 429);
  try { const r = await createInvoice(await c.req.json()); return c.json({ ...r, doc: publicDoc(r.doc) }); } catch (e) { return fail(c, e); }
});
app.get('/api/pay/invoices/:id', (c) => { const d = getDoc(c.req.param('id')); return d ? c.json(publicDoc(d)) : c.json({ error: 'No such invoice.' }, 404); });
app.post('/api/pay/invoices/:id/sync', async (c) => {
  const d = getDoc(c.req.param('id'));
  if (!d) return c.json({ error: 'No such invoice.' }, 404);
  const body = await c.req.json().catch(() => ({} as any));
  try { await syncPaid(d, { tx: body.tx, demoPayer: DRY && body.demoPayer ? String(body.demoPayer) : undefined }); return c.json(publicDoc(getDoc(d.id)!)); } catch (e) { return fail(c, e); }
});
app.post('/api/pay/business', async (c) => {
  if (!payAllowed(c, 6)) return c.json({ error: 'Too many requests from here in the last hour. Try again later.' }, 429);
  try { return c.json(await registerBusiness(await c.req.json())); } catch (e) { return fail(c, e); }
});
app.post('/api/pay/confirm', async (c) => { const b = await c.req.json().catch(() => ({} as any)); try { return c.json(await confirmBusiness(String(b.b ?? ''), String(b.c ?? ''))); } catch (e) { return fail(c, e); } });
app.get('/api/pay/desk/:token', async (c) => { try { return c.json(await desk(c.req.param('token'))); } catch (e) { return fail(c, e, 404); } });
app.get('/api/pay/desk/:token/report', async (c) => { try { return c.json(await reportFor(c.req.param('token'))); } catch (e) { return fail(c, e, 404); } });
app.post('/api/pay/desk/:token/report', async (c) => {
  if (!payAllowed(c, 6)) return c.json({ error: 'Too many requests from here in the last hour. Try again later.' }, 429);
  try { return c.json(await reportFor(c.req.param('token'), true)); } catch (e) { return fail(c, e); }
});
app.get('/api/pay/desk/:token/books.csv', async (c) => {
  try { const csv = await booksCsv(c.req.param('token')); c.header('content-type', 'text/csv; charset=utf-8'); c.header('content-disposition', 'attachment; filename="syncly-pay-books.csv"'); return c.body(csv); } catch (e) { return fail(c, e, 404); }
});
app.post('/api/pay/bills', async (c) => {
  if (!payAllowed(c, 20)) return c.json({ error: 'Too many bills from here in the last hour. Try again later.' }, 429);
  try { return c.json(publicDoc(await createBill(await c.req.json()))); } catch (e) { return fail(c, e); }
});
app.post('/api/pay/bills/:id/approve', async (c) => { try { return c.json(publicDoc(await approveBill(c.req.param('id'), await c.req.json()))); } catch (e) { return fail(c, e); } });
app.post('/api/pay/docs/:id/cancel', async (c) => { const b = await c.req.json().catch(() => ({} as any)); try { return c.json(publicDoc(cancelDoc(c.req.param('id'), String(b.token ?? '')))); } catch (e) { return fail(c, e); } });
setInterval(() => void payTick(), 60_000);

app.get('/api/books', async (c) => (isOwner(c) ? c.json(await books()) : c.json({ error: 'owner only' }, 401)));
// What anyone can see: how much work the team has done, without any money figures.
app.get('/api/stats', async (c) => {
  const b = await books();
  return c.json({ mode: b.mode, toolCalls: b.counters.toolCalls, settled: b.ledger.filter((e: any) => e.meta?.kind === 'tool' && e.meta?.settled).length, delivered: b.counters.delivered, customers: b.counters.customers });
});

// The CFO in public: what it sees, the rules it follows, and every decision it made (signed, hash-chained).
let verified: { at: number; v: Awaited<ReturnType<typeof verifyLog>> } | null = null;
// After the Boss changes the vault's limits from the Books page: the CFO re-plans now instead of at its next tick.
const nudges: number[] = [];
app.post('/api/cfo/nudge', (c) => {
  if (!isOwner(c)) return c.json({ error: 'owner only' }, 401);
  const now = Date.now();
  while (nudges.length && now - nudges[0] > 3600_000) nudges.shift();
  if (nudges.length >= 12) return c.json({ ok: false }, 429);
  nudges.push(now);
  void cfoTick('the Boss changed the vault limits');
  return c.json({ ok: true });
});
// The Boss sends what agents hold beyond their need back to the vault (owner only: it moves real money).
app.post('/api/cfo/reclaim', async (c) => {
  if (!isOwner(c)) return c.json({ error: 'owner only' }, 401);
  try { return c.json({ returned: await reclaimSurplus() }); } catch (e: any) { return c.json({ error: String(e?.message ?? e).split('\n')[0] }, 400); }
});
app.get('/api/cfo', async (c) => {
  if (!verified || Date.now() - verified.at > 60_000) verified = { at: Date.now(), v: await verifyLog() };
  const log = cfoDecisions(150);
  const count = (st: string) => log.filter((d) => d.status === st).length;
  const s = await freshSnapshot();
  const planFile = join(DATA_DIR, 'cfo', 'epoch.json');
  return c.json({
    enabled: escrowConfig().enabled, mode: CFO_MODE, policy: CFO_POLICY, snapshot: s, verify: verified.v,
    plan: existsSync(planFile) ? JSON.parse(readFileSync(planFile, 'utf8')) : null,
    metrics: { done: count('done'), escalated: count('escalated'), refused: count('refused'), wouldDo: count('would-do'), proposed: s?.proposals.total ?? 0, cosigned: s?.proposals.cosigned ?? 0 },
    screening: screeningStatus(),
    decisions: log,
  });
});
// Agents' ENS identities (ens/): every agent is a subname of hiresyncly.eth whose records the CFO keeps current.
app.get('/api/agents', async (c) => c.json(await agentsView()));
app.get('/api/agents/:role', async (c) => {
  const v = await agentView(c.req.param('role'));
  return v ? c.json(v) : c.json({ error: 'no such agent' }, 404);
});
app.post('/api/agents/sync', async (c) => {
  if (!isOwner(c)) return c.json({ error: 'owner only' }, 401);
  return c.json(await syncEns());
});
// Pay with any token on Base: the Uniswap Trading API, proxied so the key stays here.
const uniHits = new Map<string, number[]>();
const uniAllowed = (c: any) => {
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const now = Date.now();
  if (uniHits.size > 5000) uniHits.clear();
  const recent = (uniHits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  uniHits.set(ip, recent);
  return recent.length <= 30;
};
const uniRoute = (fn: (b: any) => Promise<any>) => async (c: any) => {
  if (!uniswapEnabled()) return c.json({ error: 'Paying with other tokens is switched off right now' }, 503);
  if (!uniAllowed(c)) return c.json({ error: 'Too many quotes, try again in a minute' }, 429);
  try { return c.json(await fn(await c.req.json())); }
  catch (e: any) { return c.json({ error: e.message ?? 'Uniswap error', detail: e.body }, e.status && e.status < 500 ? e.status : 502); }
};
app.get('/api/uniswap', (c) => c.json({ enabled: uniswapEnabled(), chainId: UNI_CHAIN, usdc: UNI_USDC }));
app.post('/api/uniswap/check_approval', uniRoute(checkApproval));
app.post('/api/uniswap/quote', uniRoute(uniQuote));
app.post('/api/uniswap/swap', uniRoute(uniSwap));
app.get('/api/team', (c) => c.json(shown(c, isOwner(c) ? team() : hideContactsDeep(team()))));
app.get('/api/replay', (c) => c.json({ mode: DRY ? 'demo' : 'live', orders: ((x) => (isOwner(c) ? x : x.map((o) => ({ ...o, events: o.events.map(hideEventText) }))))(shown(c, replay(Math.min(20, Math.max(1, Number(c.req.query('limit')) || 6)), c.req.query('order') || undefined))) }));
// Public: counts and Arc transactions. With the owner's key: the money figures too.
app.get('/api/traction.md', (c) => {
  if (DRY) return c.text('Traction is only reported from live books.', 404);
  c.header('content-type', 'text/markdown; charset=utf-8');
  return c.body(tractionReport({ money: isOwner(c) }).md);
});
app.get('/api/traction', (c) => (isOwner(c) ? c.json(DRY ? null : tractionReport({ money: true }).summary) : c.json({ error: 'owner only' }, 401)));
app.get('/api/books.beancount', (c) => {
  if (!isOwner(c)) return c.text('owner only', 401);
  c.header('content-type', 'text/plain; charset=utf-8');
  return c.body(beancount());
});

// Live progress of the job currently running for each order (steps + purchases), for the job page.
const liveJobs = new Map<string, { jobId: string; steps: unknown[]; receipt: unknown[] }>();
bus.on('event', (e: SynclyEvent) => {
  if (!e.orderId || !e.jobId) return;
  let l = liveJobs.get(e.orderId);
  if (!l || l.jobId !== e.jobId) liveJobs.set(e.orderId, (l = { jobId: e.jobId, steps: [], receipt: [] }));
  if (e.type === 'step') l.steps.push(e.data);
  if (e.type === 'purchase') l.receipt.push(e.data);
});

app.get('/api/events', (c) =>
  streamSSE(c, async (stream) => {
    const only = c.req.query('order');
    const send = (e: SynclyEvent) => { if (!only || e.orderId === only) void stream.writeSSE({ data: JSON.stringify(scrub(hideEventText(e))), event: e.type }); };
    bus.on('event', send);
    const ping = setInterval(() => void stream.writeSSE({ data: '{}', event: 'ping' }), 20_000);
    await new Promise<void>((resolve) => stream.onAbort(() => resolve()));
    clearInterval(ping);
    bus.off('event', send);
  }),
);

// The web app (web/, Next.js) is its own service and proxies /api here (OUTLAY_API_URL).

setInterval(() => { autoAcceptDue(); holdsDue(); }, 60_000);
// jobs a deploy or crash cut off are picked up again once the server is up
setTimeout(() => resumeInterrupted(), 5_000);
// customer sites are rebuilt with this version of the engine (their sources hold every edit the owner made)
setTimeout(() => { try { const r = rerenderAll(); console.log(`sites: rebuilt ${r.done}${r.failed.length ? `, failed ${r.failed.join('; ')}` : ''}`); } catch (e: any) { console.error(`sites: ${e?.message ?? e}`); } }, 8_000);
// the CFO's side of every open escrow: start funded jobs, submit deliveries, release, refund, cancel
let ticking = false;
async function escrowTick() {
  if (ticking || !escrowConfig().enabled || (!DRY && !hasSeed())) return;
  ticking = true;
  try {
    await refreshBondFree().catch(() => {});
    for (const id of escrowPending()) await syncEscrow(id).then(() => nairaFollowUp(id)).catch((e) => console.error(`escrow ${id}: ${e.shortMessage ?? e.message}`));
  } finally {
    ticking = false;
  }
}
setTimeout(escrowTick, 2000);
startTreasury();
startScreening(() => [...payWatchlist(), ...vendorPayees()]);
startEnsSync();
setInterval(escrowTick, 15_000);
// link each live receipt to its on-chain settlement once Circle Gateway has batched it
const settle = () => void resolveSettlements().then((n) => n && console.log(`settled ${n} receipts on Arc`)).catch(() => {});
setTimeout(settle, 3000);
setInterval(settle, 120_000);
const port = Number(process.env.PORT ?? 8790);
serve({ fetch: app.fetch, port }, () => console.log(`outlay api on :${port} (${DRY ? 'DEMO mode: no money moves' : 'LIVE'})`));
// Which mailer delivers. With Resend, live, one check email goes to Resend's test inbox so a bad key shows in the logs.
console.log(`mail: ${MAILER ?? 'off'}${MAILER === 'resend' ? ` from ${MAIL_FROM}` : ''}`);
if (MAILER === 'resend' && !DRY) resend({ to: 'delivered@resend.dev', subject: 'Syncly mail check', text: 'Startup check.', html: '<p>Startup check.</p>' })
  .then((r) => console.log(`mail check: Resend accepted it (${r.id})`), (e) => console.log(`mail check FAILED: ${e.message}`));
setInterval(() => { try { sweepStatements(); } catch { /* the folder may not exist yet */ } }, 3600_000);
// Domains: records checked, renewals reminded, unpaid years taken off (domain-billing.ts).
setInterval(() => void domainTick(), 600_000);
 // statements are deleted when the customer decides; any left over (unpaid quotes, undecided) go after 3 days
