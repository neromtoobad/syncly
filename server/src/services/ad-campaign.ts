// Ad Campaign: everything a small business needs to run paid ads on Instagram, Facebook and TikTok, in one order.
// It replaces the old Ad Campaign (ad-launch) and Promo Video (motion-ad), and keeps the best of each:
// Researcher reads the order → Scout looks for ads in the niche that have run 30+ days (an ad that keeps running is
// one that pays; used only when there are at least 3) → Analyst reads screenshots of the ads they already ran (numbers
// off the screen, verdicts from fixed rules in code) → a vision model says what each of their photos shows → Analyst
// names 3 angles → Writer writes the copy for each, told what its picture shows; code drops any line with a number
// that isn't in the order → Designer sets each angle as a feed and a Story ad in the house design system, on their
// own photos (no AI staging: the old service's one point of failure), reviewed and re-set up to twice → Producer
// makes one promo video with the Promo Video pipeline, in vertical, square and landscape → the plan (who to show it
// to, the 7-day budget test, when to stop or scale, setup steps) is computed in code → an auditor on another model
// family re-reads the copy for invented claims. A problem a customer would see that survives the rounds holds the
// job for the owner (qa.ts).
import { Job } from '../job.ts';
import { DRY, MODELS } from '../config.ts';
import { HOSTS, llm, parseJson } from '../tools.ts';
import { AISA, aisa } from '../sellers.ts';
import { dataUri, ffmpeg } from '../media.ts';
import { MAIL_BUDGET_USD, MAIL_HOST } from '../mail.ts';
import type { BusinessDetails } from '../details.ts';
import { readUpload } from '../uploads.ts';
import { prettyPhone, waLink } from '../site/facts.ts';
import { brandCandidates } from '../site/color.ts';
import { zip } from '../zip.ts';
import { headsUp, withBrandKit } from '../brandkit.ts';
import { MUSIC_LICENSE } from '../music.ts';
import { alertOwner, reviewLine } from '../qa.ts';
import { layoutsFor, safeLayout, styleFor, type KitDesign, type KitLayout, type KitPhoto, type KitSize } from '../kitdesign.ts';
import { backdrop, ctaFor, cutout, reviewLoop, shrink, sizeOf, type Planned } from './content-kit.ts';
import { campaignVideo } from './motion-ad.ts';
import { META, csvCell, diagnose, digits, dryAds, money, num, parseBudget, type Ad, type Angle, type Finding, type Goal, type Read } from './ad-launch.ts';

type Copy = { overlay: string; short: string; sub?: string; primary: string[]; headline: string[]; tiktok: string };
type Pic = { n: number; buf: Buffer; small: Buffer; shows: string; kind: string; pic: KitPhoto };

const errMsg = (e: any) => String(e?.message ?? e).slice(0, 80);
const cap = (s: unknown, n: number) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') : t; };

// test hook (demo mode only): AD_TEST_MISSING=1 makes the video fail, to exercise the hold
const testVideoFail = () => DRY && process.env.AD_TEST_MISSING === '1';

export const adCampaign = {
  id: 'ad-campaign',
  name: 'Ad Campaign',
  priceUsd: 1,
  // brand kit 0.05–0.1 + ad library 0.1 + ~8 small LLM calls + the design and video reviews ≈ 0.4–0.8 (renders are ours)
  policy: { budgetUsd: 1.6 + MAIL_BUDGET_USD, allowHosts: [HOSTS.blockrun, HOSTS.blockrunArc, HOSTS.apex, AISA, ...(MAIL_HOST ? [MAIL_HOST] : [])] },

  async run(brief: string, opts: { orderId?: string; details?: BusinessDetails } = {}): Promise<Job> {
    const job = new Job(this.id, brief, this.policy, opts.orderId);
    try {
      if (!opts.details) throw new Error('This service needs the order form.');
      job.log('researcher', 'parse', 'the niche, the mood and who buys');
      const p = parseJson<any>(await llm(job, 'researcher', [
        { role: 'system', content: 'Read a request to run paid social ads for a small business. Reply JSON only: {"product": the product or service to advertise, in a few words, "niche": 2-4 word niche used to search an ad library (e.g. "small chops catering", "skincare"), "audience": who buys, if stated, else a short sensible guess marked "(guess)", "mood": e.g. "warm and appetising", "premium", "playful", "budget": the ad budget exactly as stated or null}' },
        { role: 'user', content: brief },
      ], 'read the ad brief', { model: MODELS.fast, maxTokens: 300, json: true,
        dry: () => JSON.stringify({ product: 'party trays of small chops', niche: 'small chops catering', audience: 'Lagos party hosts, office admins and brides, 25–45 (guess)', mood: 'warm and appetising', budget: '₦5,000 a day' }) }), {});
      const { d: filled, text: pageText, notes: brandNotes } = await withBrandKit(job, opts.details, { photos: 6 });
      const d = filled!;
      const goals: Goal[] = ['messages', 'sales', 'calls', 'visits', 'followers'];
      let goal: Goal = d.adGoal && goals.includes(d.adGoal as Goal) ? (d.adGoal as Goal) : 'messages';
      if (goal === 'sales' && !d.website) goal = 'messages';
      if (goal === 'messages' && !d.whatsapp && !d.instagram) goal = d.phone ? 'calls' : goal;
      const platforms = d.adPlatforms?.length ? d.adPlatforms : ['meta' as const];
      const budget = parseBudget(d.adBudget ?? p.budget ?? undefined);
      const product = d.promote ?? p.product ?? d.offer;
      const location = [d.area, d.city].filter(Boolean).join(', ');
      const audience = d.audience ?? p.audience ?? '';
      const mood = d.tone ?? p.mood ?? 'warm';
      const cta = ctaFor(d);
      const ctaLine = [cta.label, cta.value].filter(Boolean).join(' ');
      const facts = [`Business: ${d.name}`, `Sells: ${d.offer}`, `Advertise: ${product}`, d.price && `Price: ${d.price}`, d.menu && `Menu and prices:\n${d.menu}`, `Call to action: ${ctaLine}`, location && `Where: ${location}`, audience && `Who buys: ${audience}`, d.notes && `Owner's notes: ${d.notes}`].filter(Boolean).join('\n') + (pageText ? `\nFrom their own pages (facts you may use):\n${pageText.slice(0, 3000)}` : '');

      // 1. What's paying in the niche: ads that have run 30+ days. Cited only when there are enough to learn from.
      const found: Ad[] = [];
      try {
        job.log('scout', 'ads', `ads for "${p.niche ?? d.offer}" that have run 30+ days`);
        const r = await aisa<any>(job, 'foreplay/discovery/ads', { query: { query: p.niche ?? d.offer, live: true, order: 'longest_running', running_duration_min_days: 30, limit: 12 } }, { agent: 'scout', vendor: 'Foreplay ad library (AIsa)', reason: 'long-running ads in the niche', dry: () => dryAds(p.niche ?? d.offer) });
        for (const a of r?.data ?? []) {
          const text = String(a.description ?? a.headline ?? a.name ?? '').replace(/\s+/g, ' ').trim();
          const url = a.ad_library_url ?? (a.ad_id || a.id ? `https://www.facebook.com/ads/library/?id=${a.ad_id ?? a.id}` : a.link_url ?? '');
          if (!text || found.some((x) => x.url === url || x.text === text)) continue;
          found.push({ n: found.length + 1, brand: a.brand_name ?? a.name ?? 'an advertiser', platform: a.publisher_platform ?? 'Meta', format: a.display_format ?? 'ad', days: num(a.running_duration?.days), text: text.slice(0, 280), cta: a.cta_title ?? undefined, url });
        }
      } catch (e) { job.log('scout', 'skip', `ad library: ${errMsg(e)}`); }
      const ads = found.length >= 3 ? found : [];
      if (found.length && !ads.length) job.log('scout', 'skip', `only ${found.length} long-running ad${found.length === 1 ? '' : 's'}: the angles come from the offer instead`);

      // 2. What their own ads show, read off their screenshots
      const findings: Finding[] = [];
      const screens = (d.adResults ?? []).map((id) => readUpload(id)).filter((b): b is Buffer => !!b);
      let read: Read | undefined;
      if (screens.length) {
        job.log('analyst', 'read', `${screens.length} screenshot${screens.length === 1 ? '' : 's'} of their current ads with ${MODELS.vision.split('/')[1]}`);
        read = parseJson<Read>(await llm(job, 'analyst', [
          { role: 'system', content: 'You read screenshots of ad results from Meta Ads Manager, the Instagram/Facebook boost screen or TikTok. Copy numbers exactly as shown; leave a field out if it is not on the screen. Never estimate. Reply JSON only: {"readable": true|false, "platform": "", "objective": the campaign objective or boost goal as written, "resultType": what a result is, as written (e.g. "Messaging conversations started", "Post engagements"), "spend": number, "currency": ISO code, "reach": number, "impressions": number, "results": number, "costPerResult": number, "linkClicks": number, "ctr": percent number, "frequency": number, "days": number}' },
          { role: 'user', content: [{ type: 'text', text: 'The ad results:' }, ...screens.map((b) => ({ type: 'image_url' as const, image_url: { url: `data:image/jpeg;base64,${b.toString('base64')}` } }))] },
        ], 'read their current ad results', { model: MODELS.vision, maxTokens: 400, json: true, maxUsd: 0.06,
          dry: () => JSON.stringify({ readable: true, platform: 'Instagram boost', objective: 'More profile visits', resultType: 'Post engagements', spend: 15000, currency: 'NGN', reach: 9200, impressions: 14100, results: 410, linkClicks: 62, frequency: 1.5, days: 5 }) }), { readable: false });
        for (const k of ['spend', 'reach', 'impressions', 'results', 'costPerResult', 'linkClicks', 'ctr', 'frequency', 'days'] as const) (read as any)[k] = num((read as any)[k]);
        if (read.readable) findings.push(...diagnose(read, goal));
        job.log('analyst', 'diagnose', read.readable ? `${findings.length} finding${findings.length === 1 ? '' : 's'} from fixed rules` : 'the screenshot could not be read');
      }

      // 3. Their photos, and what each one shows: flyers, people and screenshots never carry an ad
      const pics: Pic[] = [];
      for (const [i, id] of (d.photos ?? []).slice(0, 4).entries()) {
        const b = readUpload(id);
        if (!b) continue;
        try { const src = await shrink(b, 1600, 3), small = await shrink(b, 640, 5); const [w, h] = sizeOf(src); pics.push({ n: i + 1, buf: src, small, shows: '', kind: 'product', pic: { uri: dataUri(src, 'image/jpeg'), w, h, cut: false, focus: 0.5 } }); }
        catch (e) { job.log('analyst', 'skip', `photo ${i + 1} unreadable (${errMsg(e)})`); }
      }
      if (pics.length) {
        job.log('analyst', 'look', `what each of ${pics.length} photos shows`);
        const r = parseJson<{ photos: { n: number; shows: string; kind: string }[] }>(await llm(job, 'analyst', [
          { role: 'system', content: 'You sort a small business\'s photos before they are used in ads. For each numbered photo say what is in it and what kind of picture it is: "product" shows what they sell (the goods, a dish, a finished job), "people" a person or a crowd, "venue" the shop, kitchen or building, "flyer" a poster, menu or any picture with words or prices printed on it, "other" anything else (a logo, a screenshot, a blurry shot). Reply JSON only: {"photos":[{"n": number, "shows": "what is in it, max 60 characters", "kind": "product|people|venue|flyer|other"}]}' },
          { role: 'user', content: [{ type: 'text', text: `${d.name}: ${d.offer}.${d.product ? ` The owner says the photos show: ${d.product}.` : ''}` }, ...pics.flatMap((x) => [{ type: 'text' as const, text: `Photo ${x.n}` }, { type: 'image_url' as const, image_url: { url: dataUri(x.small, 'image/jpeg') } }])] },
        ], 'sort the photos', { model: MODELS.vision, maxTokens: 400, json: true, maxUsd: 0.05, dry: () => JSON.stringify({ photos: pics.map((x) => ({ n: x.n, shows: product, kind: 'product' })) }) }), { photos: [] });
        for (const x of pics) { const y = (r.photos ?? []).find((z) => Number(z?.n) === x.n); x.shows = cap(y?.shows, 60) || product; x.kind = ['product', 'people', 'venue', 'flyer', 'other'].includes(y?.kind ?? '') ? y!.kind : 'product'; x.pic.what = x.shows; }
      }
      const usable = [...pics.filter((x) => x.kind === 'product'), ...pics.filter((x) => x.kind === 'venue')];
      const setAside = pics.filter((x) => !usable.includes(x));
      if (setAside.length) job.log('analyst', 'set aside', setAside.map((x) => `photo ${x.n} (${x.kind}: ${x.shows})`).join('; '));
      // a product on a plain backdrop also gets a clean cut-out, for the "stage" layout on their colour
      let cut: KitPhoto | undefined;
      const plain = usable.find((x) => x.kind === 'product');
      if (plain && (await backdrop(plain.buf).catch(() => ({ plain: false }))).plain) {
        const c = await cutout(plain.buf).catch(() => undefined);
        if (c?.ok) cut = { uri: dataUri(c.png, 'image/png'), w: c.w, h: c.h, cut: true, what: plain.shows };
      }
      // each angle's picture: the best photo, the cut-out or the second photo, the third or the best again
      const photoFor: (KitPhoto | undefined)[] = [usable[0]?.pic, cut ?? usable[1]?.pic ?? usable[0]?.pic, usable[2]?.pic ?? usable[1]?.pic ?? usable[0]?.pic];

      // 4. Three angles
      const table = ads.map((a) => `[${a.n}] ${a.brand} · ${a.platform} ${a.format}${a.days ? ` · running ${a.days} days` : ''}${a.cta ? ` · button: ${a.cta}` : ''}\n    "${a.text.slice(0, 220)}"`).join('\n');
      job.log('analyst', 'angles', ads.length ? `3 angles from ${ads.length} long-running ads` : '3 angles from the offer');
      const planned = parseJson<{ angles: Angle[] }>(await llm(job, 'analyst', [
        { role: 'system', content: `You plan paid social ads for a small business. Give exactly 3 different angles (different reasons to buy, not 3 versions of one line), e.g. the price up front, a worry it answers, the moment it's for, what makes it different. ${ads.length ? 'Base each on the numbered ads that have kept running (an ad that runs for months is one that pays) and cite them as numbers.' : 'Base them on the offer.'} Use only facts given; never invent discounts, awards, reviews, delivery times or numbers. Reply JSON only: {"angles":[{"name": 2-4 words, "idea": one sentence on why it sells, "hook": the first line a viewer reads, max 8 words, "scene": "", "cites": [ad numbers]}]}` },
        { role: 'user', content: `${facts}\n\n${table || '(no example ads)'}` },
      ], 'plan 3 ad angles', { maxTokens: 900, json: true,
        dry: () => JSON.stringify({ angles: [{ name: 'The price, up front', idea: 'Party hosts are budgeting; showing the tray price first filters for buyers.', hook: 'Party for 20? Sorted.', scene: '', cites: [2] }, { name: 'Arrives hot', idea: 'The fear with caterers is cold food and late delivery; this answers it.', hook: 'Small chops that land hot.', scene: '', cites: [1] }, { name: 'The owambe moment', idea: 'Tie the tray to the moment guests reach for it.', hook: 'The tray everyone reaches for.', scene: '', cites: [1, 2] }] }) }), { angles: [] });
      const angles = (planned.angles ?? []).filter((a) => a?.name && a?.hook).slice(0, 3).map((a) => ({ ...a, cites: (a.cites ?? []).filter((c) => ads.some((x) => x.n === c)) }));
      const base: Angle[] = [{ name: 'The offer', idea: 'Lead with what they get.', hook: product, scene: '', cites: [] }, { name: 'The price', idea: 'Show the price so only buyers stop.', hook: d.price ? `${product}: ${d.price}` : product, scene: '', cites: [] }, { name: 'How to get it', idea: 'Make the next step obvious.', hook: cta.label, scene: '', cites: [] }];
      while (angles.length < 3) angles.push(base[angles.length]);

      // 5. Words for each angle, written knowing what its picture shows, then checked against the order
      job.log('writer', 'copy', 'the words on each ad, primary text, headlines and TikTok captions');
      const written = parseJson<{ copy: any[] }>(await llm(job, 'writer', [
        { role: 'system', content: `Write ad copy for a small business, one block per angle, in the order given. Use only facts given (never invent prices, discounts, awards, delivery times or claims). Each angle's ad is set on a picture; its words must be about what that picture shows. Rules: "overlay" is the headline printed on the ad, 2-6 words, max 34 characters; "short" is the same idea in 1-3 words, max 18 characters; "sub" is one supporting line under it, max 70 characters, or ""; "primary" is 2 primary texts for Instagram/Facebook, each under 200 characters, the first 125 characters must work alone, ending with the call to action; "headline" is 2 headlines under 40 characters; "tiktok" is a TikTok caption under 100 characters. Plain words a shopper in ${location || 'their area'} would say; no emoji, no hashtags in the overlay. Tone: ${mood}. Reply JSON only: {"copy":[{"overlay":"","short":"","sub":"","primary":["",""],"headline":["",""],"tiktok":""}]}` },
        { role: 'user', content: `${facts}\n\nAngles:\n${angles.map((a, i) => `${i + 1}. ${a.name}: ${a.idea} Hook: "${a.hook}". Its picture shows: ${photoFor[i]?.what ?? 'no photo (type only)'}`).join('\n')}` },
      ], 'write the ad copy', { maxTokens: 1500, json: true,
        dry: () => JSON.stringify({ copy: [
          { overlay: 'Party for 20? Sorted.', short: 'Party sorted', sub: 'Puff-puff, samosa, spring rolls and gizzard', primary: ['Puff-puff, samosa, spring rolls and gizzard for 20 guests: ₦25,000. Order on WhatsApp 0803 555 0142.', 'Hosting this weekend? One tray feeds 20 guests for ₦25,000. Order on WhatsApp 0803 555 0142.'], headline: ['Trays for 20 guests: ₦25,000', 'Small chops, sorted'], tiktok: 'Party for 20? ₦25,000 and it’s sorted. Order on WhatsApp.' },
          { overlay: 'They land hot.', short: 'Still hot', sub: 'Packed to arrive hot at your party', primary: ['Small chops that are still hot when your guests arrive. Order on WhatsApp 0803 555 0142.', 'No cold puff-puff at your party. Order your tray on WhatsApp 0803 555 0142.'], headline: ['Delivered hot', 'Hot small chops, your party'], tiktok: 'POV: the small chops are still hot when guests arrive. Order on WhatsApp.' },
          { overlay: 'The tray that goes first', short: 'Goes first', sub: '', primary: ['The tray your guests finish before the cake comes out. Order on WhatsApp 0803 555 0142.', 'Make your tray the first thing gone. Party trays from Tolu’s Small Chops. Order on WhatsApp 0803 555 0142.'], headline: ['The tray that goes first', 'Party trays in Lagos'], tiktok: 'The tray that goes first at every owambe. Order on WhatsApp.' },
        ] }) }), { copy: [] });
      const allowed = new Set(digits([brief, facts, ctaLine, d.notes ?? '', pageText].join('\n')));
      const unsourced = (s: string) => digits(s).filter((x) => !allowed.has(x) && ![...allowed].some((a) => a.includes(x) && x.length >= 3));
      const issues: string[] = []; // the team's notes: never in the customer's delivery
      const copy: Copy[] = angles.map((a, i) => {
        const c = written.copy?.[i] ?? {};
        const keep = (xs: unknown, max: number, fallback: string) => {
          const all = (Array.isArray(xs) ? xs : []).map((x) => String(x).trim()).filter(Boolean);
          const ok = all.filter((x) => !unsourced(x).length).map((x) => (x.length > max ? x.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : x));
          if (all.length - ok.length) issues.push(`ad ${i + 1}: ${all.length - ok.length} line${all.length - ok.length === 1 ? '' : 's'} dropped for a number that isn't in the order`);
          return ok.length ? ok : [fallback];
        };
        const clean = (x: unknown, n: number) => { const t = cap(x, n); return t && !unsourced(t).length ? t : ''; };
        const overlay = clean(c.overlay, 40) || (!unsourced(a.hook).length ? cap(a.hook, 40) : '') || cap(a.name, 40);
        return { overlay, short: clean(c.short, 22) || overlay.split(/\s+/).slice(0, 3).join(' '), sub: clean(c.sub, 74) || undefined, primary: keep(c.primary, 220, `${product}. ${ctaLine}.`), headline: keep(c.headline, 40, d.name.slice(0, 40)), tiktok: keep(c.tiktok ? [c.tiktok] : [], 100, `${product}. ${ctaLine}`)[0] };
      });

      // 6. The ads: each angle as a feed and a Story ad, in the house design system, on their own photos
      const style = styleFor(d.kind);
      const colour = d.colour ?? (await brandCandidates(usable.map((x) => ({ buf: x.small }))).catch(() => [] as string[]))[0] ?? undefined;
      const logoBuf = d.logo ? readUpload(d.logo) : undefined;
      const logo = logoBuf ? dataUri(await shrink(logoBuf, 400, 3), 'image/jpeg') : undefined;
      const priceTag = d.price && !unsourced(d.price).length ? d.price : undefined;
      const footer = [d.instagram && cta.kind !== 'dm' ? `@${d.instagram}` : '', location].filter(Boolean) as string[];
      const prefer: KitLayout[][] = [style === 'studio' ? ['split', 'polaroid', 'band'] : ['polaroid', 'split', 'band'], ['stage', 'band', 'split', 'polaroid'], ['poster', 'band', 'polaroid', 'split']];
      const grounds: KitDesign['ground'][] = ['base', cut ? 'accent' : 'deep', 'base'];
      const typeGrounds: KitDesign['ground'][] = ['accent', 'deep', 'base'];
      const used = new Map<KitSize, Set<KitLayout>>([['feed', new Set()], ['story', new Set()]]);
      const set: Planned[] = [];
      angles.forEach((a, i) => {
        const photo = photoFor[i];
        for (const size of ['feed', 'story'] as KitSize[]) {
          const fits = layoutsFor(photo, size);
          const layout = photo ? prefer[i].find((l) => fits.includes(l) && !used.get(size)!.has(l)) ?? prefer[i].find((l) => fits.includes(l)) ?? safeLayout(photo) : 'type';
          used.get(size)!.add(layout);
          set.push({ name: `ad-${i + 1}-${size}.png`, label: `ad ${i + 1} (${a.name}), ${size}`, group: `post-${i + 1}`, kind: 'png', notes: [], tries: 0, short: copy[i].short, d: {
            size, layout, style, business: d.name, colour, logo, photo, headline: copy[i].overlay, accentWords: copy[i].overlay.split(/\s+/).length > 3 ? 2 : 1,
            sub: copy[i].sub, price: priceTag, cta, footer, ground: photo ? (layout === 'poster' ? 'base' : grounds[i]) : typeGrounds[i],
          } });
        }
      });
      job.log('illustrator', 'design', `3 ads in feed and Story sizes (${[...new Set(set.map((x) => x.d.layout))].join(', ')} layouts) on ${usable.length ? `${usable.length} of their photos${cut ? ' and a cut-out' : ''}` : 'their brand colour (no usable photo)'}`);
      const reviewed = await reviewLoop(job, set, d.name, usable[0]?.pic);
      const kept = reviewed.filter((x) => x.buf);
      for (const x of kept) job.files.push({ name: x.name, content: x.buf! });
      for (const x of reviewed) issues.push(...x.notes.map((n) => `${x.label}: ${n}`));
      for (const [i] of angles.entries()) if (!kept.some((x) => x.group === `post-${i + 1}`)) issues.push(`ad ${i + 1} is missing: no design of it passed the review`);
      job.save();

      // 7. One promo video, in every shape, from the Promo Video pipeline, led by the first angle
      job.log('producer', 'video', 'one promo video in vertical, square and landscape, led by the first angle');
      const video = testVideoFail()
        ? { ok: false, problems: ['the video did not render (test)'], what: [] as string[], files: [] as { format: string; name: string }[], seconds: 0, track: undefined }
        : await campaignVideo(job, `${brief}\n\nThe video's main angle: ${angles[0].name}. ${angles[0].idea} Open with something like: "${copy[0].overlay}".`, { d, text: pageText }, { stem: 'ad-video' });
      issues.push(...video.problems.map((x) => `video: ${x}`));
      if (!video.ok) issues.push('the video is missing');
      job.save();

      // 8. Who to show it to (the model only suggests interests; location and age come from the order)
      let interests: string[] = [];
      try {
        interests = parseJson<{ interests: string[] }>(await llm(job, 'analyst', [
          { role: 'system', content: 'Suggest 3-5 Meta ads interest targets (real interest categories, 1-3 words each) for people likely to buy this. Reply JSON only: {"interests": [...]}' },
          { role: 'user', content: facts },
        ], 'suggest interests', { model: MODELS.fast, maxTokens: 150, json: true, dry: () => JSON.stringify({ interests: ['Party planning', 'Weddings', 'Nigerian cuisine', 'Event planning'] }) }), { interests: [] }).interests.filter((x) => typeof x === 'string' && x.length < 40).slice(0, 5);
      } catch (e) { job.log('analyst', 'skip', `interests: ${errMsg(e)}`); }

      // 9. The copy, re-read by a model from another family for invented claims
      const audit = parseJson<{ issues: string[] }>(await llm(job, 'auditor', [
        { role: 'system', content: 'Check ad copy against the facts given. Flag any price, discount, delivery time, claim or fact that is not in the facts. Reply JSON only: {"issues": [short strings]}.' },
        { role: 'user', content: `Facts:\n${facts}\n\nCopy: ${JSON.stringify(copy)}` },
      ], 'check the copy for invented claims', { model: MODELS.auditor, maxTokens: 400, json: true, dry: () => JSON.stringify({ issues: [] }) }), { issues: [] });
      issues.push(...(audit.issues ?? []).map((x) => `copy: ${x}`));

      // 10. The plan, in code
      const meta = META[goal];
      const where = goal === 'visits' ? `about 5 km around ${d.address ?? location}` : d.city && d.area ? `${d.city}, starting with ${d.area} and the areas around it` : location || 'where you deliver';
      const link = goal === 'messages' && d.whatsapp ? waLink(d.whatsapp, `Hi ${d.name}, I saw your ad`) : d.website;
      const files = (i: number) => kept.filter((x) => x.group === `post-${i + 1}`).map((x) => `\`${x.name}\` (${x.d.size === 'feed' ? '4:5' : '9:16'})`);
      const vMain = video.files.find((f) => f.format === 'vertical')?.name, vSquare = video.files.find((f) => f.format === 'square')?.name, vWide = video.files.find((f) => f.format === 'landscape')?.name;
      const onPlatforms = platforms.includes('tiktok') ? (platforms.includes('meta') ? 'Instagram, Facebook and TikTok' : 'TikTok') : 'Instagram and Facebook';
      const L: string[] = [];
      L.push(`# Ad campaign: ${d.name}`, '',
        `**3 ads ready to run on ${onPlatforms}${video.ok ? `, a ${Math.round(video.seconds)}-second video in every shape` : ''}, and a 7-day plan${budget ? ` for ${budget.text}` : ''}.** The goal: ${meta.result}${goal === 'messages' && d.whatsapp ? ` on WhatsApp (${prettyPhone(d.whatsapp)})` : ''}.`, '');
      L.push('## Start here', '',
        `1. The ads: \`ad-1-feed.png\` to \`ad-3-feed.png\` for the feed, the \`-story.png\` versions for Stories and WhatsApp Status${vMain ? `, and \`${vMain}\` for Reels, Stories and TikTok` : ''}.`,
        `2. Set up one campaign with the 3 ads (steps below${budget ? `, ${money(budget.daily, budget.currency)} a day` : ''}).`,
        '3. Reply to every message within minutes for the first week: an ad only works if the chat that follows does.',
        `4. On day 3, pause the ad that brings the least ${meta.result}. On day 7, keep the best one running.`,
        '5. Write down the numbers each day in `ad-tracker.csv`.', '');
      if (findings.length || read) {
        L.push('## What your current ads show', '');
        if (read && !read.readable) L.push('We couldn\'t read the numbers in your screenshot. Send a clearer one with a revision and we\'ll add this part.', '');
        for (const f of findings) L.push(`**${f.title}.** ${f.detail} ${f.fix}`, '');
        if (read?.readable) L.push(`_Numbers as read from your screenshot${read.platform ? ` (${read.platform})` : ''}. The verdicts come from fixed rules, not an AI's opinion._`, '');
      }
      L.push('## The 3 ads', '');
      if (ads.length) L.push('Each angle is built on ads in your niche that have kept running for a month or more; an advertiser only keeps paying for an ad that brings customers.', '');
      for (const [i, an] of angles.entries()) {
        const ev = an.cites.map((c) => ads.find((x) => x.n === c)!).filter(Boolean);
        L.push(`### ${i + 1}. ${an.name}`, '', an.idea, '', ...(ev.length ? [`Seen working: ${ev.map((x) => `${x.brand}${x.days ? ` (running ${x.days} days)` : ''}, “${x.text.slice(0, 90)}${x.text.length > 90 ? '…' : ''}”`).join('; ')}.`, ''] : []));
        L.push(`- **On the ad:** ${copy[i].overlay}`, '- **Primary text:**', ...copy[i].primary.map((x) => `  - ${x}`), `- **Headline:** ${copy[i].headline.join(' / ')}`, `- **Button:** ${meta.button}`, ...(platforms.includes('tiktok') ? [`- **TikTok caption:** ${copy[i].tiktok}`] : []), `- **Files:** ${files(i).join(', ') || 'none (see the note below)'}`, '');
      }
      if (video.ok) L.push('## The video', '', ...video.what.map((w) => `- ${w}`),
        `- **Every shape from one storyboard:** ${[vMain && `\`${vMain}\` (9:16) for Reels, Stories, TikTok and Status`, vSquare && `\`${vSquare}\` (1:1) for the feed`, vWide && `\`${vWide}\` (16:9) for YouTube, Facebook and your website`].filter(Boolean).join(', ')}. Each shape is laid out on its own, not cropped.`,
        ...(video.track ? [`- Music licence: ${MUSIC_LICENSE}`] : []), '- Put it in all 3 ads as the Stories and Reels version: one strong video works across every angle.', '');
      L.push('## Who to show it to', '',
        `- **Where:** ${where}.`,
        `- **Age:** ${d.audience ? `as you described: ${d.audience}` : 'leave it broad (18 to 65+) and let Meta find buyers; narrow it only if you know your buyers well'}.`,
        `- **Audience:** switch on Advantage+ audience.${interests.length ? ` Add these as suggestions: ${interests.join(', ')}.` : ''}`,
        '- **Placements:** Advantage+ placements, so the feed and Story sizes are both used.', '');
      L.push('## Budget and the 7-day test', '');
      if (budget) L.push(`- **${money(budget.daily, budget.currency)} a day for 7 days** (${money(budget.daily * 7, budget.currency)} in total)${budget.amount !== budget.daily ? `, from your budget of ${budget.text}` : ''}. One campaign, one ad set, 3 ads: Meta shifts the money towards the ad that works.`);
      else L.push('- You didn\'t give a budget. Pick a daily amount you can afford to lose for 7 days while you learn what works; one campaign, one ad set, 3 ads.');
      L.push(`- **Day 3:** pause any ad whose cost per ${meta.result.replace(/s$/, '')} is more than double the best ad's.`,
        `- **Day 7:** keep the best ad. If its cost per ${meta.result.replace(/s$/, '')} is one you're happy with, raise the daily budget by about 20% every 3 days. Big jumps make Meta start learning again.`,
        `- **What a result is worth:** count how many ${meta.result} turn into orders this week. That tells you what you can afford to pay for one.`,
        ...(read?.readable && read.spend && read.results && !findings.some((f) => /attention/.test(f.title)) ? [`- **Number to beat:** your current ads cost about ${money(read.spend / read.results, read.currency ?? 'NGN')} per result.`] : []), '');
      if (platforms.includes('meta')) {
        L.push('## Set it up: Instagram and Facebook', '', '**In Meta Ads Manager** (adsmanager.facebook.com, or the Meta Ads Manager app):', '',
          `1. Create, then choose the **${meta.objective}** objective.`,
          `2. In the ad set, set the conversion location to **${meta.where}**${goal === 'messages' && d.whatsapp ? ` and connect ${prettyPhone(d.whatsapp)}` : ''}${goal === 'sales' && d.website ? ` and use ${d.website}` : ''}.`,
          `3. Budget: ${budget ? `daily, ${money(budget.daily, budget.currency)}` : 'daily'}; schedule 7 days.`,
          `4. Audience: ${where}; Advantage+ audience on. Placements: Advantage+.`,
          `5. Add one ad per angle. Under Media, customise by placement: \`ad-N-feed.png\` for Feeds, ${vMain ? `\`${vMain}\`` : '`ad-N-story.png`'} for Stories and Reels; paste the primary text and headline; button **${meta.button}**${link ? `; link ${link}` : ''}.`,
          '6. Publish. Meta reviews ads before they run, usually within a day.', '');
        if (meta.boost) L.push(`**Quicker, from the Instagram app:** open the post, tap Boost, choose **${meta.boost}**, set the audience and budget as above. You get fewer controls than Ads Manager, but it's the right goal, not "more likes".`, '');
      }
      if (platforms.includes('tiktok')) {
        L.push('## Set it up: TikTok', '', '**In TikTok Ads Manager** (ads.tiktok.com):', '',
          `1. Create a campaign with the **${goal === 'followers' ? 'Community interaction' : 'Traffic'}** objective.`,
          `2. Ad group: location ${where}; ${budget ? `daily budget ${money(budget.daily, budget.currency)}` : 'a daily budget'}; automatic placement.`,
          `3. Ads: ${vMain ? `\`${vMain}\` three times, once with each angle's TikTok caption from above` : 'TikTok runs video; ask for a revision and we send the video'}${link && goal !== 'followers' ? `, and the link ${link}` : ''}. TikTok moves the budget to the caption that works.`, '');
      }
      const designNotes = reviewed.flatMap((x) => x.notes);
      L.push('## Checks', '',
        `- Every number in the copy was matched against your order and your own pages; ${issues.some((x) => /dropped/.test(x)) ? 'lines with a number you never gave were left out' : 'none were invented'}. A second AI from a different company re-read the copy for invented claims.`,
        reviewLine('Every ad and every scene of the video', [...designNotes, ...video.problems]),
        ...(kept.length < set.length ? [`- ${set.length - kept.length} of the 6 ad sizes didn't pass our review and were left out rather than sent with a visible problem. Ask for a revision and we make them again.`] : []),
        ...(usable.length ? [] : ['- We had no usable photo of your product, so the ads are set in type on your brand colour. Send 1 to 3 clear photos in a revision and we put your product on every ad.']),
        '- Ads don\'t guarantee sales. The test is built so that you find out fast, and cheaply, what works.', '');
      L.push('Files: the 6 ads, the video in every shape, `ad-copy.csv` (every line, ready to paste), `ad-tracker.csv` (a 7-day log), and `ad-campaign.zip` with everything.');
      job.deliverable = L.join('\n') + headsUp(brandNotes);

      const copyRows = [['ad', 'platform', 'placement', 'creative', 'primary_text', 'headline', 'button', 'link'].join(',')];
      for (const [i, an] of angles.entries()) for (const [k, pt] of copy[i].primary.entries()) {
        copyRows.push([`${i + 1}. ${an.name}`, 'Instagram/Facebook', 'feed', `ad-${i + 1}-feed.png`, pt, copy[i].headline[k] ?? copy[i].headline[0], meta.button, link ?? ''].map(csvCell).join(','));
        copyRows.push([`${i + 1}. ${an.name}`, 'Instagram/Facebook', 'stories and reels', vMain ?? `ad-${i + 1}-story.png`, pt, copy[i].headline[k] ?? copy[i].headline[0], meta.button, link ?? ''].map(csvCell).join(','));
      }
      if (platforms.includes('tiktok') && vMain) for (const [i, an] of angles.entries()) copyRows.push([`${i + 1}. ${an.name}`, 'TikTok', 'in-feed', vMain, copy[i].tiktok, '', '', goal === 'followers' ? '' : link ?? ''].map(csvCell).join(','));
      const start = new Date(Date.now() + 86400_000);
      const tracker = [['day', 'date', 'ad', 'spend', meta.result, 'orders', 'sales', 'notes'].join(',')];
      for (let day = 0; day < 7; day++) for (const label of angles.map((an, i) => `${i + 1}. ${an.name}`)) tracker.push([day + 1, new Date(start.getTime() + day * 86400_000).toISOString().slice(0, 10), label, '', '', '', '', ''].map(csvCell).join(','));
      job.files.push({ name: 'ad-copy.csv', content: copyRows.join('\n') + '\n' }, { name: 'ad-tracker.csv', content: tracker.join('\n') + '\n' });
      job.files.push({ name: 'ad-campaign.zip', content: zip([...job.files.map((f) => ({ name: f.name, data: f.content })), { name: 'plan.md', data: job.deliverable }]) });

      job.qa = { verdict: issues.length ? 'revise' : 'pass', notes: issues.join(' | ') || 'ads, video and copy checked', model: `rules + ${MODELS.vision} + ${MODELS.auditor}` };
      await alertOwner(job, issues);
      job.status = kept.length || video.ok ? 'delivered' : 'failed';
      if (job.status === 'failed') job.error = 'No ad and no video could be made.';
    } catch (e: any) {
      job.status = 'failed';
      job.error = String(e?.message ?? e);
      console.error('  ✗', job.error);
    }
    job.save();
    return job;
  },
};
