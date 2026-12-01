// Find Customers: for a freelancer or a business that wants more clients. Tell us what you sell and where; the team
// works out who buys it, finds them, and hands you a contact list with a first message for each.
// Researcher parses the brief → Analyst decides who pays for it (businesses, people, or both) and names up to 3 kinds of
// local business worth messaging: buyers when businesses buy it, partners who serve the same people when it's sold to
// people (never sellers of the same thing). Each kind gets a Maps sign only when the sign is a real reason to buy →
// Scout pulls them from Google Maps, centred on the town (open web if Maps is down) → rules rank who fits the sign best
// and drop duplicates, far-away results and competitors → Reader looks for a published email on the best fits' own
// sites; Investigator checks each one can receive mail → Scout searches for people publicly asking for this right now
// and for the groups where they ask → Writer drafts one first message per lead from its real data, where to find more,
// and a 7-day plan → deterministic QA. Every Nigerian mobile gets a one-tap WhatsApp link with its message already
// typed, and the CSV doubles as a tracker (status, date sent, follow-up day). Syncly never contacts anyone for you.
// `findLeads` is the engine; Get Customers runs it beside the Google check.
import { Job } from '../job.ts';
import { MODELS } from '../config.ts';
import { HOSTS, emailsIn, llm, mapsSearch, parseJson, verifyEmails, webPlaces, webRead, webSearch, type Place } from '../tools.ts';
import { MAIL_BUDGET_USD, MAIL_HOST } from '../mail.ts';
import type { BusinessDetails } from '../details.ts';

type Signal = 'no_website' | 'few_reviews' | 'any';
export type SellsTo = 'businesses' | 'people' | 'both';
export type Segment = { name: string; why: string; role: 'buyer' | 'partner'; signal: Signal; signalText: string; queries: string[] };
type Spec = { offer: string; seller: string; location: string; target: string | null; want: number; intent: string[] };
export type Lead = Place & { segment: string; role: 'buyer' | 'partner'; fit: boolean; phoneE164?: string; domain?: string; email?: string; emailOk?: boolean; message?: string };
export type Hit = { title: string; link: string; snippet: string; who: string };

const csvCell = (v: unknown) => { const s = v === undefined || v === null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const hostOf = (u?: string) => { try { return u ? new URL(u.startsWith('http') ? u : `https://${u}`).host.replace(/^www\./, '') : ''; } catch { return ''; } };
const SOCIAL = /facebook|instagram|linktr|wa\.me|whatsapp|google|booking\.com|tripadvisor|tiktok|x\.com|twitter/;
export function normPhone(p?: string): string | undefined {
  if (!p) return undefined;
  const first = p.split(/[\/,;|]|\bor\b/i).find((x) => (x.match(/\d/g) ?? []).length >= 7) ?? p;
  const d = first.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) return d;
  if (d.startsWith('234')) return '+' + d;
  if (d.startsWith('0') && d.length === 11) return '+234' + d.slice(1);
  return d || undefined;
}
// a Nigerian mobile (WhatsApp lives on mobiles; 01/09 landlines and short codes don't)
export const isMobile = (e?: string) => !!e && /^\+234[789][01]\d{8}$/.test(e);
/** One tap opens WhatsApp with the message already typed; they read it and press send. */
export const waWith = (e: string, text?: string) => `https://wa.me/${e.slice(1)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
const fits = (p: Place, s: Signal) => (s === 'no_website' ? !p.website || SOCIAL.test(hostOf(p.website)) : s === 'few_reviews' ? (p.ratingCount ?? 0) < 25 : true);
const squash = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};

export type LeadInput = {
  brief: string; offer: string; seller: string; location: string; target: string | null; want: number; intent?: string[];
  /** the town's centre (a map pin or the middle of the Maps results): searches start there and far results are dropped */
  center?: { lat: number; lng: number }; gl?: string;
  /** the business itself and the competitors we already know of: never a lead */
  skip?: string[];
};
export type LeadResult = {
  sellsTo: SellsTo; segments: Segment[]; leads: Lead[]; asking: Hit[]; groups: Hit[];
  places: string[]; plan: string[]; pitch: string; followup: string;
  reachable: number; onWa: number; issues: string[]; hardFail: boolean; csv: string;
};

/** Who buys it, who to message, a first message for each, and who is asking for it in public right now. */
export async function findLeads(job: Job, x: LeadInput): Promise<LeadResult> {
  const want = Math.min(40, Math.max(10, x.want || 30));
  const where = x.location;

  // 1. Who pays for it, and who to message: buyers when businesses buy it, partners when people do
  job.log('analyst', 'who buys', x.target ? `you said who: ${x.target}` : `working out who pays for ${x.offer} in ${where}`);
  const plan = parseJson<{ sells_to?: string; segments?: Segment[]; intent?: string[] }>(await llm(job, 'analyst', [
    { role: 'system', content: `You find customers for small businesses and freelancers. Someone (${x.seller || 'a seller'}) sells "${x.offer}" in ${where}.${x.target ? ` They say their customers are: "${x.target}".` : ''}
First decide who pays for it: "businesses" (mainly businesses, schools, churches, offices or other organisations pay), "people" (mainly individuals buying for themselves, their family or their home), or "both".
Then name up to 3 kinds of LOCAL BUSINESS or organisation in ${where}, findable on Google Maps, worth messaging:
- When businesses pay: kinds that BUY this offer ("role": "buyer").
- When only people pay: businesses that serve the same people and can send customers over or stock it ("role": "partner"), e.g. for a cake baker: event planners and party venues; for a phone seller: repair shops that get asked for new phones. Never businesses that sell the same thing: those are competitors.
${x.target ? `Stay with the customers they named; split them into kinds only if that helps the search.` : ''}
For each kind, the Google Maps sign that it needs this offer NOW, only when the sign really is a reason to buy THIS offer: "no_website" (no website of its own: a reason to buy web, branding or online-presence work), "few_reviews" (fewer than 25 reviews, so new or small: a reason to buy setup, stock, marketing or photos), else "any". Having a website or a Maps listing is never a reason to buy.
"queries": 2 Google Maps searches that find that kind of business, each naming the type and the place, e.g. "event planners in Wuse, Abuja".
"intent": 3 web searches that find people publicly asking for this offer in ${where} right now, as people really write: one plain ("need a photographer in Abuja"), one asking for a recommendation, and one aimed at a forum or Facebook group where people in that country ask for such things.
Reply JSON only: {"sells_to": "businesses"|"people"|"both", "segments": [{"name": short label, "why": one concrete sentence, "role": "buyer"|"partner", "signal": "no_website"|"few_reviews"|"any", "signalText": the sign in plain words, "queries": [2 searches]}], "intent": [3 searches]}` },
    { role: 'user', content: x.brief },
  ], 'work out who pays for it and who to message', { model: MODELS.maker, maxTokens: 1000, json: true,
    dry: () => JSON.stringify({ sells_to: 'businesses', segments: [
      { name: 'New restaurants and cafés', why: 'they open with a sign and an Instagram page but no brand system', role: 'buyer', signal: 'few_reviews', signalText: 'fewer than 25 reviews, so likely new', queries: ['restaurant in Wuse, Abuja', 'cafe in Abuja'] },
      { name: 'Salons and spas', why: 'they compete on looks and need a logo, price list and flyers', role: 'buyer', signal: 'no_website', signalText: 'no website of their own', queries: ['hair salon in Wuse, Abuja', 'spa in Abuja'] },
      { name: 'Private schools', why: 'they rebrand for each new session and print a lot', role: 'buyer', signal: 'any', signalText: 'any', queries: ['private school in Abuja'] },
    ], intent: ['need a graphic designer in Abuja', 'can anyone recommend a logo designer Abuja', 'logo designer Abuja facebook group'] }) }), {});
  const sellsTo: SellsTo = (['businesses', 'people', 'both'] as const).find((s) => s === plan.sells_to) ?? 'both';
  const town = where.split(',')[0].trim();
  let segments: Segment[] = (plan.segments ?? []).filter((s) => s?.name && s.queries?.length).slice(0, 3).map((s) => ({
    ...s,
    role: s.role === 'partner' || (sellsTo === 'people' && s.role !== 'buyer') ? 'partner' : 'buyer',
    signal: (['no_website', 'few_reviews', 'any'] as Signal[]).includes(s.signal) ? s.signal : 'any',
    // every Maps search names the place: a bare "hair salon" searches the whole country
    queries: s.queries.slice(0, 2).map((q) => (!town || q.toLowerCase().includes(town.toLowerCase()) ? q : /\sin\s/i.test(q) ? `${q}, ${town}` : `${q} in ${town}`)),
  }));
  if (!segments.length) segments = [{ name: x.target ?? x.offer, why: '', role: 'buyer', signal: 'any', signalText: 'any', queries: [`${x.target ?? x.offer} in ${where}`] }];
  const intent = (x.intent?.length ? x.intent : plan.intent ?? []).filter((q) => typeof q === 'string' && q.trim()).slice(0, 3);
  job.log('analyst', 'segments', `sold to ${sellsTo}: ${segments.map((s) => `${s.name} (${s.role}${s.signal !== 'any' ? `, ${s.signalText}` : ''})`).join(' · ')}`);

  // 2. Find them: Google Maps, two searches per kind, centred on the town; the open web if Maps is down
  const skip = (x.skip ?? []).map(squash).filter((k) => k.length >= 4);
  const isSkipped = (t: string) => skip.some((k) => squash(t).includes(k) || k.includes(squash(t)));
  const byKey = new Map<string, Lead>();
  let mapsDown = false, calls = 0, far = 0, rivals = 0;
  const add = (p: Place, s: Segment) => {
    if (x.center && p.lat !== undefined && p.lng !== undefined && km(x.center, { lat: p.lat, lng: p.lng }) > 30) { far++; return; }
    if (isSkipped(p.title)) { rivals++; return; }
    const key = `${p.title}|${p.address ?? ''}`.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, { ...p, segment: s.name, role: s.role, fit: fits(p, s.signal) });
  };
  for (const s of segments) {
    for (const q of s.queries) {
      if (mapsDown || calls >= 6) break;
      job.log('scout', 'maps', `"${q}"`);
      try {
        calls++;
        for (const p of await mapsSearch(job, 'scout', q, `find ${s.name}`, 1, x.center ? { ...x.center, gl: x.gl } : undefined)) add(p, s);
      } catch (e: any) {
        if (/verification|temporarily unavailable/i.test(String(e?.message ?? e))) { mapsDown = true; job.log('scout', 'switch', 'the Maps seller cannot take payments right now; searching the open web instead'); }
        else job.log('scout', 'skip', `"${q}" failed; moving on`);
      }
    }
    if (mapsDown) for (const p of await webPlaces(job, { category: s.name, location: where, queries: s.queries }, 15)) add(p, s);
  }
  if (far || rivals) job.log('scout', 'skip', [far ? `${far} more than 30 km away` : '', rivals ? `${rivals} that are you or a competitor` : ''].filter(Boolean).join(', ') + ' left out');
  // rank: shows the sign first, then reachable (a phone), then the better known
  const all = [...byKey.values()].map((l) => ({ ...l, phoneE164: normPhone(l.phone), domain: l.website && !SOCIAL.test(hostOf(l.website)) ? hostOf(l.website) : undefined }));
  const leads = all.sort((a, b) => Number(b.fit) - Number(a.fit) || Number(!!b.phoneE164) - Number(!!a.phoneE164) || (b.ratingCount ?? 0) - (a.ratingCount ?? 0)).slice(0, want);
  job.log('scout', 'shortlist', `${leads.length} of ${all.length} businesses kept, ${leads.filter((l) => l.fit).length} showing the sign`);

  // 3. Emails, cheapest first: read the best fits' own sites, then check every address can receive mail
  const withSite = leads.filter((l) => l.domain).slice(0, 12);
  if (withSite.length) {
    job.log('reader', 'read sites', `${withSite.length} sites for a published email`);
    try {
      const pages = await webRead(job, 'reader', withSite.flatMap((l) => [`https://${l.domain}`, `https://${l.domain}/contact`]), 'look for a published contact email');
      for (const l of withSite) { const text = pages.filter((p) => hostOf(p.url) === l.domain).map((p) => p.text).join('\n'); const e = emailsIn(text); l.email = e.find((m) => m.endsWith('@' + l.domain)) ?? e[0]; }
      const toCheck = leads.filter((l) => l.email);
      if (toCheck.length) {
        job.log('investigator', 'verify', `${toCheck.length} emails`);
        const v = new Map((await verifyEmails(job, 'investigator', toCheck.map((l) => l.email!), 'check each address can receive mail')).map((r) => [r.email, r.ok]));
        for (const l of toCheck) { l.emailOk = !!v.get(l.email!); if (!l.emailOk) l.email = undefined; }
      }
    } catch (e: any) {
      job.log('reader', 'skip', `emails skipped (${String(e?.message ?? e).slice(0, 60)})`);
      for (const l of withSite) if (!l.emailOk) l.email = undefined;
    }
  }

  // 4. People asking for it right now, and the groups where they ask
  let found: { title: string; link: string; snippet: string }[] = [];
  for (const q of intent) {
    try { job.log('scout', 'listen', `"${q}"`); found.push(...(await webSearch(job, 'scout', q, 'people publicly asking for this offer'))); } catch { /* one search failing is fine */ }
  }
  found = found.filter((h, i, a) => a.findIndex((y) => y.link === h.link) === i).slice(0, 24);

  // 5. Messages, where to find more, and the plan, in one call from the real data only
  job.log('writer', 'messages', `${leads.length} first messages, who is asking, a 7-day plan`);
  const out = parseJson<{ messages: { i: number; message: string }[]; asking: { i: number; who: string; kind?: string }[]; places: string[]; plan: string[]; pitch: string; followup?: string }>(await llm(job, 'writer', [
    { role: 'system', content: `You help ${x.seller || 'a seller'} who sells "${x.offer}" in ${where} win customers. Reply JSON only:
{"messages": [{"i": lead index, "message": a first WhatsApp or DM message to that business, max 45 words, warm and specific: name the business and one real thing from its data (its area, its rating, that it has no website, that it's new). For a "buyer", one line on what you offer them and a simple question. For a "partner", suggest working together: their customers need what you sell, so you could send each other customers; ask if they're open to it. No invented facts, no flattery clichés, no prices unless given.}],
"asking": [{"i": search result index, "kind": "person" when a real person or business is clearly asking for this kind of offer, or "group" when it is a group, forum thread or community where people in ${where} ask for it, "who": one line on who is asking and for what, or what the group is}] (skip articles, directories, adverts and sellers),
"places": [3-5 specific places to find more of these customers: named online communities, platforms, markets, associations or events in ${where}; only ones you are confident exist],
"plan": [7 short lines, Day 1 to Day 7, a realistic outreach plan using this list${sellsTo !== 'businesses' ? ' and the people asking' : ''}],
"pitch": a 3-sentence pitch they can paste anywhere,
"followup": one short, friendly follow-up for anyone who hasn't replied after 3 days, max 30 words, with {name} where the business name goes}` },
    { role: 'user', content: JSON.stringify({ leads: leads.map((l, i) => ({ i, name: l.title, type: l.segment, role: l.role, category: l.category, area: l.address, rating: l.rating, reviews: l.ratingCount, has_website: !!l.domain })), search_results: found.map((h, i) => ({ i, title: h.title, link: h.link, snippet: h.snippet })) }) },
  ], 'write the messages and the plan', { maxTokens: 4000, json: true,
    dry: () => JSON.stringify({ messages: leads.map((l, i) => ({ i, message: `Hi ${l.title}, saw you on ${l.address ?? 'Google Maps'}. I help businesses like yours with ${x.offer}. Can I send a few ideas?` })), asking: found.slice(0, 3).map((_, i) => ({ i, kind: i === 2 ? 'group' : 'person', who: i === 2 ? 'A local group where people ask for recommendations' : 'Someone asking for a recommendation' })), places: ['Abuja Business Network on Facebook', 'Jiji services section'], plan: ['Day 1: message the 10 best fits'], pitch: `I help ${segments[0].name} with ${x.offer}.`, followup: 'Hi {name}, just following up on my message from a few days ago. Happy to send a quick sample if that helps.' }) }),
    { messages: [], asking: [], places: [], plan: [], pitch: '' });
  for (const m of out.messages ?? []) if (leads[m.i]) leads[m.i].message = String(m.message ?? '').slice(0, 400);
  const hits = (out.asking ?? []).filter((a) => found[a.i]).map((a) => ({ ...found[a.i], who: String(a.who ?? ''), kind: a.kind === 'group' ? 'group' : 'person' }));
  const asking = hits.filter((h) => h.kind === 'person'), groups = hits.filter((h) => h.kind === 'group');

  // 6. Deterministic QA
  const reachable = leads.filter((l) => l.phoneE164 || l.email).length;
  const noMsg = leads.filter((l) => !l.message).length;
  const unnamed = leads.filter((l) => l.message && !l.message.toLowerCase().includes(l.title.split(/\s+/)[0].toLowerCase())).length;
  const issues = [
    leads.length < want ? `${leads.length} of ${want} leads found` : '',
    reachable < leads.length ? `${leads.length - reachable} leads have no phone or email (Maps shows none)` : '',
    noMsg ? `${noMsg} leads without a message` : '',
    unnamed ? `${unnamed} messages don't name the business` : '',
  ].filter(Boolean);
  const hardFail = leads.length === 0 || reachable === 0 || noMsg > Math.ceil(leads.length * 0.2);
  job.log('auditor', 'check', `leads ${hardFail ? 'FAIL' : 'pass'}${issues.length ? `: ${issues.join('; ')}` : ''}`);

  // the list doubles as a tracker: open it in Google Sheets or Excel, tap the WhatsApp link, mark the status
  const follow = String(out.followup ?? '').trim().slice(0, 300);
  const followFor = (l: Lead) => (follow.includes('{name}') ? follow.replace(/\{name\}/g, l.title) : follow);
  const header = ['business', 'customer type', 'why them', 'shows the sign', 'phone', 'whatsapp (tap to open with the message typed)', 'email', 'website', 'address', 'rating', 'reviews', 'first message', 'status', 'date sent', 'follow up on (day 3)', 'follow-up message', 'follow-up whatsapp', 'notes'];
  const csv = [header.join(','), ...leads.map((l) => [l.title, l.segment, l.role === 'partner' ? 'can send you customers' : 'buys this', l.fit ? 'yes' : 'no', l.phoneE164, isMobile(l.phoneE164) ? waWith(l.phoneE164!, l.message) : '', l.email, l.domain ? `https://${l.domain}` : '', l.address, l.rating, l.ratingCount, l.message, 'to message', '', '', follow ? followFor(l) : '', follow && isMobile(l.phoneE164) ? waWith(l.phoneE164!, followFor(l)) : '', ''].map(csvCell).join(','))].join('\n') + '\n';
  const onWa = leads.filter((l) => l.message && isMobile(l.phoneE164)).length;
  return { sellsTo, segments, leads, asking, groups, places: (out.places ?? []).map(String).slice(0, 5), plan: (out.plan ?? []).map(String).slice(0, 7), pitch: String(out.pitch ?? ''), followup: follow, reachable, onWa, issues, hardFail, csv };
}

/** "Send" for a lead: a WhatsApp link with the message typed, else the number or the email. */
export const sendCell = (l: Lead) => (isMobile(l.phoneE164) ? `[WhatsApp](${waWith(l.phoneE164!, l.message)})` : l.phoneE164 ? `Call ${l.phoneE164}` : l.email ?? '');

export const findCustomers = {
  id: 'find-customers',
  name: 'Find Customers',
  priceUsd: 2,
  policy: { budgetUsd: 0.9 + MAIL_BUDGET_USD, allowHosts: [HOSTS.blockrun, HOSTS.orthogonal, HOSTS.apex, HOSTS.exa, ...(MAIL_HOST ? [MAIL_HOST] : [])] },

  async run(brief: string, opts: { orderId?: string; details?: BusinessDetails } = {}): Promise<Job> {
    const job = new Job(this.id, brief, this.policy, opts.orderId);
    try {
      // 1. What they sell, where, and whether they already know who to target
      job.log('researcher', 'parse', 'what you sell, where, and who you want to reach');
      const spec = parseJson<Spec>(await llm(job, 'researcher', [
        { role: 'system', content: 'Parse a request from a freelancer or business that wants new customers. Reply JSON only: {"offer": what they sell (one sentence), "seller": who they are (e.g. "a freelance graphic designer", "a bakery"), "location": where they work or deliver (area, city, country; "Nigeria" if only the country is clear), "target": the type of customer they named, or null if they did not say, "want": number of leads (default 30, max 40), "intent": []}' },
        { role: 'user', content: brief },
      ], 'parse the request', { model: MODELS.fast, maxTokens: 400, json: true,
        dry: () => JSON.stringify({ offer: 'logo and brand design', seller: 'a freelance graphic designer', location: 'Abuja, Nigeria', target: null, want: 25, intent: [] }) }),
        { offer: brief, seller: '', location: '', target: null, want: 30, intent: [] });

      const r = await findLeads(job, { brief, offer: spec.offer, seller: spec.seller, location: spec.location, target: spec.target, want: spec.want, intent: spec.intent });
      const { leads, segments } = r;
      job.qa = { verdict: r.hardFail ? 'revise' : 'pass', notes: r.issues.join(' | '), model: 'deterministic rules' };
      job.files.push({ name: 'customers.csv', content: r.csv });
      const top = leads.filter((l) => l.message).slice(0, 15);
      job.deliverable = [
        `# ${leads.length} potential customers for ${spec.offer}, ${spec.location}`,
        `## Who buys it`,
        ...segments.map((s) => `- **${s.name}**${s.role === 'partner' ? ' (they can send you customers)' : ''}${s.why ? `: ${s.why.trim().replace(/[.!]?$/, '.')}` : ''}${s.signal !== 'any' ? ` Best sign they need it now: ${s.signalText}.` : ''} (${leads.filter((l) => l.segment === s.name).length} found)`),
        `## Your list`,
        `${r.reachable} of ${leads.length} have a phone${leads.some((l) => l.email) ? ` or an email that passed a deliverability check (${leads.filter((l) => l.email).length} emails)` : ''}. ${leads.filter((l) => l.fit).length} show the sign they need you now and are at the top. Every row has a first message written from its real Google Maps data. **${r.onWa} are one tap away:** the WhatsApp link opens the chat with the message already typed, so you read it, change anything you like, and press send. Syncly never contacts anyone for you.`,
        `| Business | Type | First message | Send |\n|---|---|---|---|\n` + top.map((l) => `| ${l.title.replace(/\|/g, '/')} | ${l.segment} | ${(l.message ?? '').replace(/\|/g, '/')} | ${sendCell(l)} |`).join('\n'),
        `## Track your replies`,
        `\`customers.csv\` has all ${leads.length}, and it's a tracker too: open it in Google Sheets or Excel, and as you go mark each one's **status** (sent, replied, meeting, won, not now), the **date sent**, and the day to **follow up** (3 days later).${r.followup ? ` Each row has a follow-up message ready${r.onWa ? ', with its own WhatsApp link' : ''}: _${r.followup.replace(/\{name\}/g, '[business]')}_` : ''} One in ten replying is a good week; most sales come from the follow-up.`,
        ...(r.asking.length ? [`## People asking for this right now`, ...r.asking.slice(0, 6).map((a) => `- ${a.who} [${a.title}](${a.link})`)] : []),
        ...(r.groups.length || r.places.length ? [`## Where to find more`, ...r.groups.slice(0, 4).map((a) => `- ${a.who} [${a.title}](${a.link})`), ...r.places.map((p) => `- ${p}`)] : []),
        ...(r.plan.length ? [`## Your next 7 days`, ...r.plan.map((p) => `- ${p}`)] : []),
        ...(r.pitch ? [`## A pitch to paste anywhere`, `> ${r.pitch}`] : []),
        ...(r.issues.length ? [`> Notes: ${r.issues.join('; ')}`] : []),
      ].join('\n\n');
      job.status = r.hardFail ? 'failed' : 'delivered';
      if (r.hardFail) job.error = `QA failed: ${r.issues.join('; ')}`;
    } catch (e: any) {
      job.status = 'failed';
      job.error = String(e?.message ?? e);
      console.error('  ✗', job.error);
    }
    job.save();
    return job;
  },
};
