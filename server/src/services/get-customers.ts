// Get Customers: Market & Google Report + Find Customers in one job, read first on a phone. It answers two questions:
// can customers who search find you, and who can you message this week?
// Researcher parses the brief (the order form wins) → Scout finds the Google listing and, when there is one, its full
// Business Profile; Reader reads the business's own site. Then three lanes:
//  (a) ChatGPT, with web search, gets 2 customer questions (3 with the owner's own): one by name, one asking for a
//      recommendation. Analyst checks every statement against the record, code checks every quote word for word, the
//      Auditor (another model family) re-judges blind. Gemini, Claude and Perplexity are left out: they dropped out of
//      real jobs, and at $0.10 an answer they were most of the cost.
//  (b) Scout searches Google Maps for what customers type, from 5 spots around the listing's pin (the middle and 1.5 km
//      north, east, south and west), or once for the town when there's no pin; results far from the town are dropped.
//      Then the newest and lowest-rated reviews → Writer drafts the profile description and review replies from the
//      record only → code and the Auditor check them; failures get one rewrite.
//  (c) once the Maps results are in (they give the town's centre and the competitors to leave out), findLeads: who pays
//      for the offer, up to 40 local businesses to message with a first message each, and people asking right now.
// → the fix list (profile rules, Maps, ChatGPT) is ranked in code → the report: this week's 3 actions and the first 10
// businesses to message on one phone screen; the evidence after it.
import { Job } from '../job.ts';
import { MODELS } from '../config.ts';
import { HOSTS } from '../tools.ts';
import { AISA } from '../sellers.ts';
import { htmlToPng } from '../browser.ts';
import { MAIL_BUDGET_USD, MAIL_HOST } from '../mail.ts';
import type { BusinessDetails } from '../details.ts';
import {
  addOwnerFacts, auditAnswers, cell, csvCell, errMsg, gatherTruth, GENERIC, hostOf, nameScore, nOf, place, readSpec, recordText, today, uniq, words,
  type Fix, type Kind,
} from './ai-answer-audit.ts';
import {
  AI_RANK, cellText, descriptionIssues, fmt, getOnGoogle, gridHtml, hasPin, list, many, mapsHints, MAX_DESC, pasteReady, pickReviews, profileGaps,
  readReviews, replyIssues, rivalsOf, runGrid, searched, searchesFor, stars, stats, STEP_KM, townCentre, first, type Listing, type Search,
} from './get-found.ts';
import { findLeads, sendCell, type LeadResult } from './find-customers.ts';

const squash = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
/** The fix texts were written for the Market & Google Report's numbered sections. */
const here = (t: string) => t.replace(/\(section 5(, [^)]*)?\)/g, '(in “Ready to paste” below$1)').replace(/in section 5/g, 'in “Ready to paste” below').replace(/section 5/g, '“Ready to paste” below');
const minutes = (t: string) => (/claim your|verify|create (a|your)|add your business|get on google/i.test(t) ? 20 : /review|repl/i.test(t) ? 15 : /photo|picture/i.test(t) ? 10 : /hours|phone|website|category|description|address/i.test(t) ? 5 : 10);

export const getCustomers = {
  id: 'get-customers',
  name: 'Get Customers',
  priceUsd: 2,
  // ~3 ChatGPT answers at 0.10 + Business Profile 0.10 (only with a listing) + 10 Maps grid searches and 6 lead searches
  // at 0.006 + reviews, site read, 3 web searches, an email check + ~10 LLM calls ≈ 0.55–0.70. The cap keeps it under 0.90.
  policy: { budgetUsd: 0.9 + MAIL_BUDGET_USD, allowHosts: [HOSTS.blockrun, HOSTS.blockrunArc, HOSTS.orthogonal, HOSTS.apex, HOSTS.exa, AISA, ...(MAIL_HOST ? [MAIL_HOST] : [])] },

  async run(brief: string, opts: { orderId?: string; details?: BusinessDetails } = {}): Promise<Job> {
    const job = new Job(this.id, brief, this.policy, opts.orderId);
    try {
      // 1. The brief (the order form's values are exact), the Maps link, the record
      const d = opts.details;
      const { spec, raw } = await readSpec(job, brief, d, {
        fields: '"searches": the phrases the request says customers type into Google to find a business like this, as a list of at most 2 (e.g. ["jollof rice yaba"]), else [], "offer": what the business sells in one sentence, "seller": who they are in a few words (e.g. "a bakery", "a freelance photographer"), "target": the customers the request names, or null if it names none',
        dry: { searches: [], offer: 'Nigerian food, eat in and delivery', seller: 'a restaurant', target: null },
      });
      const where = place(spec);
      const link = d?.maps ?? brief.match(/https?:\/\/(?:www\.)?(?:google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps)[^\s)>"]*/i)?.[0];
      const hints = await mapsHints(link);
      if (link) job.log('scout', 'link', `the Google Maps link: ${[hints.cid ? `place id ${hints.cid}` : '', hints.lat !== undefined ? 'a map pin' : '', hints.name ? `"${hints.name}"` : ''].filter(Boolean).join(', ') || 'nothing we could read'}`);
      const truth = await gatherTruth(job, spec, hints);
      addOwnerFacts(job, truth, d);
      const searches = searchesFor(spec, d, raw.searches, job);
      const drop = [...GENERIC, ...words(spec.area), ...words(spec.city)];
      const isUs = (l: Listing) => (truth.cid && l.cid ? l.cid === truth.cid : nameScore(l.title, spec.name, drop) >= 0.6 || (!!truth.domain && hostOf(l.website) === truth.domain));
      const sources = [recordText(spec, truth), d?.offer ? `The owner describes the business as: ${d.offer}` : '', truth.topics.length ? `What its Google reviews mention most: ${truth.topics.join(', ')}` : ''].filter(Boolean).join('\n');
      const offer = d?.offer ?? (typeof raw.offer === 'string' && raw.offer.trim() ? raw.offer.trim() : spec.service);

      // 2. Three lanes. ChatGPT starts first; with no listing and no website there's nothing to check answers about
      // the business against, so it's only asked for a recommendation (and the owner's own question).
      const kinds: Kind[] = truth.listing || truth.domain ? ['status', 'best'] : ['best'];
      const aiRun = auditAnswers(job, spec, truth, d, { engines: ['chatgpt'], kinds, mentions: false });
      const center = hasPin(truth) ? { lat: truth.lat!, lng: truth.lng! } : undefined;
      const mapsRun = (async () => {
        const grid = await runGrid(job, spec, searches, center, isUs, 5);
        const rivals = rivalsOf(grid, isUs);
        job.log('analyst', 'rank', grid.map((s) => { const st = stats(s); return `"${s.q}": top 3 at ${st.top3} of ${st.n}, shown at ${st.found}`; }).join('; ') + (rivals[0] ? `; above you most: ${rivals[0].title}` : ''));
        let png: Buffer | undefined;
        if (grid.some((s) => s.cells.length > 1 && searched(s).length)) {
          try { const g = gridHtml(spec, grid); png = await htmlToPng(g.html, g.w, g.h); job.log('analyst', 'chart', 'the grid picture (rendered on our server)'); }
          catch (e) { job.log('analyst', 'skip', `grid picture failed (${errMsg(e).slice(0, 60)})`); }
        }
        // the leads start now: the grid gives the town's centre when there's no pin, and the competitors to leave out
        const town = center ?? townCentre(grid.flatMap((s) => s.cells.flatMap((c) => c.all)), spec);
        const leadsRun = findLeads(job, {
          brief, offer, seller: typeof raw.seller === 'string' ? raw.seller : spec.category, location: [where, spec.country].filter(Boolean).join(', '),
          target: d?.audience || (typeof raw.target === 'string' && raw.target.trim() ? raw.target.trim() : null), want: 30,
          center: town, gl: spec.countryIso.toLowerCase() || undefined, skip: [spec.name, ...rivals.slice(0, 12).map((r) => r.title), ...(d?.competitors ?? [])],
        }).catch((e) => { job.log('scout', 'skip', `the customer list didn't finish (${errMsg(e).slice(0, 60)})`); return null; });
        const reviews = truth.cid ? await readReviews(job, spec, truth.cid) : [];
        if (truth.cid) job.log('scout', 'reviews', `${nOf(reviews.length, 'review')} read (${reviews.filter((r) => r.rating <= 3).length} with 3 stars or fewer)`);
        const paste = await pasteReady(job, spec, truth, d, where, sources, pickReviews(reviews));
        return { grid, rivals, png, reviews, paste, leads: await leadsRun };
      })();
      const [ai, mp] = await Promise.allSettled([aiRun, mapsRun]);
      if (mp.status === 'rejected') throw mp.reason;
      const r = ai.status === 'fulfilled' ? ai.value : null;
      if (ai.status === 'rejected') job.log('investigator', 'skip', `the ChatGPT check didn't finish (${errMsg(ai.reason).slice(0, 60)})`);
      const { grid, rivals, png, reviews, paste, leads } = mp.value;
      // an answer whose printed quotes aren't word for word in it can't be shown: the section is left out
      const aiOk = !!r && r.literal && r.answered.length > 0;

      // 3. Who outranks you, profile gaps, one fix list
      const total = grid.reduce((s, x) => s + searched(x).length, 0);
      const gridOk = total > 0;
      const top = rivals.slice(0, 5);
      const common = new Set([...GENERIC, ...words(`${spec.area} ${spec.city} ${spec.category} ${spec.categoryPlural} ${truth.category ?? ''} restaurant kitchen shop store place`)]);
      const named = (d?.competitors ?? []).filter((h) => squash(h).length >= 4 && !common.has(squash(h))).map((h) => ({ h, r: rivals.find((x) => squash(x.title).includes(squash(h)) || (squash(x.title).length >= 5 && squash(h).includes(squash(x.title)))) }));
      const kept = paste.drafts.filter((x) => !x.dropped);
      const gaps = profileGaps(spec, truth, d, rivals.slice(0, 3), reviews, kept.length, paste.desc, new Set(aiOk ? r!.fixes.map((f) => f.key) : []), aiOk ? r!.rivals : []);
      const gapCount = gaps.filter((x) => x.ok === false).length;
      job.log('analyst', 'profile', `${nOf(gapCount, 'profile gap')}: ${gaps.filter((x) => x.ok === false).map((x) => x.item.toLowerCase()).join(', ') || 'none'}`);
      const fixes: Fix[] = gaps.filter((x) => x.long && x.rank !== undefined).map((x) => ({ key: `profile:${x.item}`, rank: x.rank!, text: here(x.long!) }));
      const weak = grid.filter((s) => { const st = stats(s); return st.n && st.top3 < st.n / 2; });
      if (weak.length && truth.listing) {
        const lead = rivals[0];
        fixes.push({ key: 'maps', rank: 5, text: `**Show up in the top 3 for ${list(weak.map((s) => `“${s.q}”`))}.** ${weak.map((s) => { const st = stats(s); return `For “${s.q}” you're in the top 3 at ${st.top3} of the ${st.n} spots we searched from${st.missing ? ` and not in the results at ${st.missing}` : ''}`; }).join('; ')}.${lead ? ` ${lead.title} shows above you at ${lead.above} of ${total} searches.` : ''} Google ranks Maps results by how well a profile matches the search, how close it is, and how well known it is (reviews and rating). You can't move closer, so work on the other two: a description and categories that say "${spec.service}", the profile fixes in this list, and more reviews.` });
      }
      const profileReviews = gaps.some((x) => x.item === 'Rating and reviews' && x.long);
      if (aiOk) for (const f of r!.fixes) {
        const rank = AI_RANK[f.key];
        if (rank === null || rank === undefined || (f.key === 'reviews' && profileReviews)) continue;
        fixes.push({ ...f, text: f.text.replace(/AI assistants|the assistants/g, 'ChatGPT'), rank });
      }
      fixes.sort((a, b) => a.rank - b.rank);

      // 4. Deterministic QA across the whole report
      const failedCells = grid.reduce((s, x) => s + x.cells.filter((c) => c.error).length, 0);
      const descIssues = descriptionIssues(paste.desc, sources).filter((x) => !(paste.descFrom === 'record' && /too short/.test(x)));
      const replyBad = kept.filter((x) => replyIssues(x.reply, x.review, sources).length);
      const L0: LeadResult | null = leads;
      const issues = [
        ...(r ? r.issues : ['the ChatGPT check did not finish']),
        r && !r.literal ? 'a ChatGPT quote was not word for word in its answer, so that section was left out' : '',
        !gridOk ? 'no Maps searches came back' : failedCells ? `${failedCells} of ${failedCells + total} Maps searches failed` : '',
        !hasPin(truth) && truth.listing ? 'no map pin for the listing, so each search ran once for the area' : '',
        descIssues.length ? `description: ${descIssues.join(', ')}` : '',
        replyBad.length ? `${many(replyBad.length, 'reply', 'replies')} still failing a code check` : '',
        ...paste.notes,
        ...(L0 ? L0.issues.map((x) => `customer list: ${x}`) : ['the customer list did not finish']),
      ].filter(Boolean);
      const leadsOk = !!L0 && !L0.hardFail;
      // the job fails only when neither half came back: no customers to message and nothing from Google
      const hardFail = !leadsOk && !gridOk && !truth.listing;
      job.log('auditor', 'report', `whole report ${hardFail ? 'FAIL' : 'pass'}: ${issues.join('; ') || 'all checks passed'}`);
      job.qa = { verdict: hardFail || !leadsOk || !gridOk || !aiOk || !paste.audited || descIssues.length || replyBad.length ? 'revise' : 'pass', notes: issues.join(' | '), model: `${MODELS.auditor} (blind re-judge of ChatGPT's answers, check of texts to post) + deterministic checks (quotes, grid, numbers, length, leads)` };

      // 5. The report. The owner reads the first screen on a phone: what to do this week and who to message first.
      const leadList = leadsOk ? L0!.leads.filter((l) => l.message) : [];
      const first10 = leadList.slice(0, 10);
      const disc = aiOk ? r!.disc : [];
      const namedIn = aiOk ? r!.named.length : 0;
      const top3All = grid.reduce((s, x) => s + stats(x).top3, 0);
      const bar = [
        leadsOk ? `${leadList.length} businesses to message` : '',
        L0?.asking.length ? `${L0.asking.length} ${L0.asking.length === 1 ? 'person' : 'people'} asking for what you sell` : '',
        truth.listing ? (gridOk ? `Google Maps: top 3 at ${top3All} of ${total} searches` : '') : 'Not on Google Maps yet',
        truth.listing ? `Google profile: ${nOf(gapCount, 'thing')} to fix` : '',
        aiOk && disc.length ? `ChatGPT: ${namedIn ? 'recommends you' : "doesn't recommend you"}${r!.wrong.length ? `, ${nOf(r!.wrong.length, 'wrong fact')}` : ''}` : '',
      ].filter(Boolean);
      const lead0 = rivals[0];
      const summary = [
        !truth.listing ? `${spec.name} isn't on Google Maps yet, so customers searching for a ${spec.category} in ${where} find others first${lead0 ? `, most often ${lead0.title}` : ''}.`
          : !gridOk ? `We couldn't search Google Maps for you this time.`
          : `On Google Maps you're in the top 3 at ${top3All} of the ${total} searches we ran${lead0 ? `; ${lead0.title} shows above you most often (${lead0.above} of ${total})` : ''}.`,
        aiOk && disc.length ? `Asked for a good ${spec.category} in ${where}, ChatGPT ${namedIn ? 'named you' : `didn't name you${r!.rivals[0] ? `; it named ${list(r!.rivals.slice(0, 2).map((x) => x.name))}` : ''}`}.${r!.worst ? ` Its most harmful mistake: “${r!.worst.f.quote.replace(/\*\*|__|[*`]/g, '').replace(/\s+/g, ' ').trim()}”.` : ''}` : '',
        leadsOk ? `We found ${leadList.length} ${L0!.sellsTo === 'people' ? 'businesses that serve your customers and can send them your way' : 'businesses likely to buy from you'}, each with a first message written for it${L0!.onWa ? `; ${L0!.onWa} open in WhatsApp with the message already typed` : ''}.` : '',
      ].filter(Boolean).join(' ');

      const L: string[] = [`# ${spec.name}: get customers`, '', `${spec.name} · ${spec.category} · ${where} · checked ${today()}`, '', `**${bar.join(' · ')}**`, '', summary, ''];
      const week = [
        ...(first10.length ? [{ text: `**Message the ${first10.length} businesses below.** Tap each WhatsApp link: the chat opens with the message typed; read it, change anything, press send. Mark each one in \`customers.csv\` as you go.`, mins: 20 }] : []),
        ...fixes.map((f) => ({ text: f.text, mins: minutes(f.text) })),
      ].slice(0, 3);
      L.push('## This week', '', ...(week.length ? week.map((f, i) => `${i + 1}. ${f.text} *(about ${f.mins} minutes)*`) : ['Nothing urgent: you show up well and ChatGPT got your facts right. Re-check in a month; both change.']), '',
        week.length ? `About ${week.reduce((t, f) => t + f.mins, 0)} minutes in all. The texts you need are in “Ready to paste” below; everything after the list is the evidence.` : '', '');

      if (first10.length) {
        L.push(`## Your first ${first10.length} to message`, '', `The best fits from ${leadList.length}; all of them are in \`customers.csv\`, which is also your tracker.`, '',
          '| Business | Why them | First message | Send |', '|---|---|---|---|',
          ...first10.map((l) => `| ${cell(l.title)} | ${cell(`${l.segment}${l.role === 'partner' ? ': can send you customers' : ''}${l.fit && L0!.segments.find((s) => s.name === l.segment)?.signal !== 'any' ? `; ${L0!.segments.find((s) => s.name === l.segment)!.signalText}` : ''}`)} | ${cell(l.message)} | ${sendCell(l)} |`), '');
      } else L.push('## Businesses to message', '', L0 ? `We couldn't build a list you can use this time (${L0.issues.join('; ') || 'nothing came back'}). Ask for a revision and we'll run it again.` : `The customer list didn't finish this time. Ask for a revision and we'll run it again.`, '');
      if (L0?.asking.length) L.push('## People asking for this right now', '', ...L0.asking.slice(0, 6).map((a) => `- ${a.who} [${a.title}](${a.link})`), '');
      if (!truth.listing) L.push(...getOnGoogle(spec, d).map(here), '');

      L.push('---', '', '# The detail', '');
      L.push('## Where you show on Google Maps', '');
      if (!truth.listing) L.push(`We found no Google listing for ${spec.name}, so you can't appear in these results yet. Here is what customers see instead.`, '');
      const pinned = grid.some((s) => s.cells.length > 1);
      const ofs = uniq(grid.flatMap((s) => searched(s).map((c) => c.of)));
      if (!gridOk) L.push('The Maps searches did not come back this time, so there are no positions to show. Ask for a revision and we will run them again.', '');
      else {
        if (pinned) L.push(`We searched Google Maps from 5 spots: your listing's own location (the middle) and ${STEP_KM} km north, east, south and west of it, the way a customer standing there would. Each number is your position in the list Google showed; customers look at the first 3. “>${ofs.length === 1 ? ofs[0] : 'N'}” means you weren't in the results Google returned there.${png ? ' The picture is `maps-grid.png`.' : ''}`, '');
        for (const s of grid as Search[]) {
          const st = stats(s);
          if (!st.n) { L.push(`- **“${s.q}”**: the searches failed, so there are no positions to show.`, ''); continue; }
          if (s.cells.length === 1) {
            const c = s.cells[0];
            L.push(`- **“${s.q}”**, searched once for ${where}: ${truth.listing ? (c.rank ? `you're **#${c.rank}** of ${c.of}` : `you're not in the ${c.of} results`) : `${c.of} businesses came back`}.`);
            continue;
          }
          const at = (row: number, col: number) => { const c = s.cells.find((x) => x.pt.row === row && x.pt.col === col); return !c ? '' : c.rank && c.rank <= 3 ? `**${cellText(c)}**` : cellText(c); };
          L.push(`### “${s.q}”`, '', `**Top 3 at ${st.top3} of ${st.n} spots · in the results at ${st.found} of ${st.n}${st.best ? ` · best position ${st.best}` : ''}**`, '',
            '| | West | Middle | East |', '|---|---|---|---|', ...[0, 1, 2].map((row) => `| **${['North', 'Middle', 'South'][row]}** | ${[0, 1, 2].map((col) => at(row, col)).join(' | ')} |`), '');
        }
        if (!pinned) L.push('');
      }

      L.push(truth.listing ? '## Who shows above you' : '## Who customers find instead', '');
      const shown = [...top, ...named.map((x) => x.r).filter((x): x is NonNullable<typeof x> => !!x && !top.includes(x))];
      if (shown.length) {
        const ownRow = grid.flatMap((s) => s.cells.flatMap((c) => c.all.filter(isUs)))[0];
        L.push(`| Business | ${truth.listing ? 'Above you' : 'Shown in'} | Rating | Reviews | Website | Hours on Google |`, '|---|---|---|---|---|---|');
        if (truth.listing) L.push(`| **You: ${cell(spec.name)}** | — | ${stars(truth.rating ?? ownRow?.rating)} | ${fmt(truth.reviews ?? ownRow?.reviews)} | ${hostOf(truth.website) || 'None'} | ${truth.hours?.length ? 'Yes' : ownRow?.hours ? 'Yes' : 'No'} |`);
        for (const x of shown) L.push(`| ${cell(x.title)}${named.some((n) => n.r === x) ? ' (you named them)' : ''} | ${x.above} of ${total} searches | ${stars(x.last.rating)} | ${fmt(x.last.reviews)} | ${hostOf(x.last.website) || 'None'} | ${x.last.hours ? 'Yes' : 'No'} |`);
        const absent = named.filter((x) => !x.r).map((x) => x.h);
        L.push('', `From the Google Maps results we pulled on ${today()}.${absent.length ? ` You also named ${list(absent.map((h) => `“${h}”`))}: ${absent.length === 1 ? 'it' : 'they'} didn't appear in any of the ${total} searches.` : ''}`, '');
      } else L.push(gridOk ? 'No other businesses showed above you.' : 'No Maps results to compare this time.', '');

      if (truth.listing) {
        L.push('## Your Google profile', '', `Checked against what Google returned on ${today()}, most urgent first. ${gapCount ? `${nOf(gapCount, 'thing')} to fix.` : 'Nothing to fix.'}`, '', '| | What Google shows | Fix |', '|---|---|---|');
        const order = [...gaps].sort((a, b) => (a.ok === false ? 0 : a.ok ? 1 : 2) - (b.ok === false ? 0 : b.ok ? 1 : 2) || (a.rank ?? 99) - (b.rank ?? 99));
        for (const x of order) L.push(`| ${x.item} | ${cell(x.shows)} | ${x.ok === false ? `**${cell(here(x.fix ?? 'See the fix list'))}**` : x.ok ? 'Good' : 'Not checked'} |`);
        L.push('');
      }

      L.push('## Ready to paste', '', '### Your Google profile description', '',
        `${paste.desc.length} of Google's ${MAX_DESC} characters${paste.descFrom === 'record' ? ', put together from your record' : ''}. ${truth.listing ? 'On Google, search your business name, choose Edit profile, and paste it under Description.' : 'Paste it under Description when you create your profile.'}`, '',
        ...paste.desc.split('\n').map((x) => `> ${x}`), '');
      if (paste.drafts.length || reviews.length) {
        L.push('### Replies to your reviews', '');
        if (kept.length) {
          L.push('Read each one before you post it (on your profile, open Reviews and choose Reply) and change anything that isn\'t right. None of them promises a refund, discount or anything free.', '');
          for (const x of kept) L.push(`**${first(x.review.who)}, ${nOf(x.review.rating, 'star')}${x.review.when ? `, ${x.review.when}` : ''}:** “${cell(x.review.text)}”`, '', ...x.reply.split('\n').map((l) => `> ${l}`), '');
        } else L.push(!paste.picked ? 'Every review we read already has a reply from you.' : paste.drafts.length ? 'None of the drafts passed our checks.' : 'We could not draft replies this time.', '');
        const left = paste.drafts.filter((x) => x.dropped);
        if (left.length) L.push(`We left ${many(left.length, 'reply', 'replies')} for you to write yourself, because the draft failed our checks twice: ${left.map((x) => `${first(x.review.who)} (${x.review.rating} stars): “${cell(x.review.text.slice(0, 120))}”`).join('; ')}.`, '');
      }
      if (L0?.pitch) L.push('### A pitch to paste anywhere', '', `> ${L0.pitch}`, '');
      if (L0?.followup) L.push('### A follow-up for anyone who hasn\'t replied in 3 days', '', `> ${L0.followup.replace(/\{name\}/g, '[business]')}`, '', 'Each row in `customers.csv` has it ready, with its own WhatsApp link. Most sales come from the follow-up.', '');

      if (aiOk) {
        L.push('## What ChatGPT says about you', '', `We asked ChatGPT, with web search on, ${nOf(r!.prompts.length, 'question')} a customer would ask: ${r!.prompts.map((p) => `“${p.text}”`).join(', ')}.`, '', r!.md.stats, '',
          ...r!.md.wrongFacts('###'), ...r!.md.madeUp('###'), ...r!.md.unanswered('###').map((x) => x.replace(/the assistants/g, 'ChatGPT')),
          ...(r!.rivals.length ? ['### Who ChatGPT recommends instead', '', ...r!.rivals.slice(0, 5).map((x) => `- ${x.name}`), ''] : []));
      }

      if (fixes.length) {
        L.push('## Every fix, most urgent first', '', ...fixes.slice(0, 8).map((f, i) => `${i + 1}. ${f.text}`), '');
        if (fixes.length > 8) L.push(`${many(fixes.length - 8, 'smaller fix', 'smaller fixes')} not shown: ${fixes.slice(8).map((f) => f.text.match(/^\*\*(.+?)\*\*/)?.[1] ?? '').filter(Boolean).join(' ')}`, '');
      }
      if (leadsOk) {
        const segs = L0!.segments;
        L.push('## Who buys from you', '', `${L0!.sellsTo === 'people' ? 'You sell mostly to people, so the list is businesses that serve the same people and can send them to you, plus people asking in public.' : L0!.sellsTo === 'both' ? 'Both people and businesses buy what you sell; the list is the businesses.' : 'Businesses buy what you sell.'}`, '',
          ...segs.map((s) => `- **${s.name}**${s.role === 'partner' ? ' (can send you customers)' : ''}${s.why ? `: ${s.why.trim().replace(/[.!]?$/, '.')}` : ''}${s.signal !== 'any' ? ` Best sign they need it now: ${s.signalText}.` : ''} (${L0!.leads.filter((l) => l.segment === s.name).length} found)`), '',
          `${L0!.reachable} of ${L0!.leads.length} have a phone${L0!.leads.some((l) => l.email) ? ` or an email that passed a deliverability check (${L0!.leads.filter((l) => l.email).length} emails)` : ''}. Syncly never contacts anyone for you.`, '');
        if (L0!.groups.length || L0!.places.length) L.push('## Where to find more', '', ...L0!.groups.slice(0, 4).map((a) => `- ${a.who} [${a.title}](${a.link})`), ...L0!.places.map((p) => `- ${p}`), '');
        if (L0!.plan.length) L.push('## Your next 7 days', '', ...L0!.plan.map((p) => `- ${p}`), '');
      }

      // the evidence a curious owner can open: every answer, the record we checked against, and the method
      const D: string[] = [`# How we checked: ${spec.name}`, ''];
      if (r) D.push(...r.md.detail('##'), ...r.md.record('##'));
      D.push('## How this was done', '',
        `- **Google Maps:** ${nOf(searches.length, 'search')} (${searches.map((q) => `“${q}”`).join(', ')}${d?.searches ? ', as you gave them' : ', from your category and area'}) ${pinned ? `from 5 spots ${STEP_KM} km apart around your listing's map pin` : `once each for ${where}, because we had no map pin`}, through Serper's Google Maps results on ${today()}. Results more than 30 km from ${pinned ? 'your pin' : 'the town'}, or in another country, are left out. Your listing was matched by its Google ID${truth.cid ? '' : ' (we had none, so by its name and website)'}; a similar name is never counted as you.${failedCells ? ` ${many(failedCells, 'search', 'searches')} failed and show as “?”.` : ''} Results also depend on time, device and the customer's own history: this is a snapshot.`,
        ...(truth.listing ? [`- **Google profile:** fixed rules run on your Business Profile as Google returned it (through DataForSEO), compared with the details you gave us, your website and the businesses above you. No model decides what's a gap.`] : []),
        `- **Texts to paste:** written from your record only. Code checked the description's length (Google allows ${MAX_DESC} characters), that it has no links, phone numbers or prices, and that every number in it and in the replies is in your record or the review. ${paste.audited ? `An independent model (${MODELS.auditor}) then checked them for promises and invented facts.` : 'The independent check did not answer this time, so they were checked by code only: read them carefully.'}`,
        `- **Businesses to message:** found on Google Maps${L0 ? ` with ${nOf(L0.segments.reduce((t, s) => t + s.queries.length, 0), 'search')} (${L0.segments.flatMap((s) => s.queries).map((q) => `“${q}”`).join(', ')})` : ''}, centred on ${where}. You, and the businesses that show up for your own searches, are left out: they're competitors. Emails come only from each business's own website and passed a deliverability check. Every first message is written from that business's Google Maps details.`,
        ...(r ? r.md.method.map((x) => x.replace(/^- (\d+ questions?)/, '- **ChatGPT:** $1')) : []),
        '', `Files: \`customers.csv\` (every business, its first message and a WhatsApp link, and columns to track replies)${png ? ', `maps-grid.png` (the grid picture)' : ''}, \`maps-grid.csv\` (every Maps search and who showed above you)${r ? ', `answers.csv` and `ai-answers.md` (ChatGPT\'s answers in full, with sources)' : ''}.`);
      if (issues.length) D.push('', `> QA notes: ${issues.join('; ')}.`);
      L.push('---', '', '*ChatGPT\'s answers in full, the record we checked them against and how each check was done are in `how-we-checked.md`, attached.*');
      job.deliverable = L.join('\n');

      if (L0) job.files.push({ name: 'customers.csv', content: L0.csv });
      if (png) job.files.push({ name: 'maps-grid.png', content: png });
      const rows = grid.flatMap((s) => s.cells.map((c) => [s.q, c.pt.label, c.pt.lat?.toFixed(6) ?? '', c.pt.lng?.toFixed(6) ?? '', c.rank ?? '', c.of || '',
        c.all.slice(0, 3).map((l) => `${l.position}. ${l.title}`).join(' | '), c.above.map((l) => l.title).join(' | '), c.error ?? (c.rank ? '' : `not in the ${c.of} results`)].map(csvCell).join(',')));
      job.files.push({ name: 'maps-grid.csv', content: ['search,spot,latitude,longitude,your_position,results_returned,top_3,shown_above_you,note', ...rows].join('\n') + '\n' }, { name: 'how-we-checked.md', content: D.filter((x, i) => x !== '' || D[i - 1] !== '').join('\n') + '\n' }, ...(r ? r.files : []));

      job.status = hardFail ? 'failed' : 'delivered';
      if (hardFail) job.error = `QA failed: ${issues.join('; ')}`;
    } catch (e: any) {
      job.status = 'failed';
      job.error = errMsg(e);
      console.error('  ✗', job.error);
    }
    job.save();
    return job;
  },
};
