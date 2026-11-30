// The site plan: the only thing the model writes. It picks a theme, a brand colour from candidates, the
// sections in order with one variant each, which real photos, items and reviews go where, and short
// copy for fixed slots with hard length limits. validatePlan() repairs what it can and reports the rest.
import { usableNumber, type Facts, type Kind } from './facts.ts';
import { FRAMES, THEMES, type Frame, type ThemeId } from './themes.ts';
import { pickAccent } from './color.ts';

export type Action = 'whatsapp' | 'call' | 'directions' | 'menu' | 'book';

/** A call to action's own words: a label that names the thing ("See packages & dates") and the WhatsApp message it opens. */
export type CtaCopy = { label?: string; wa?: string };

export type Section =
  | { kind: 'strip' }
  | { kind: 'ticker' }
  | { kind: 'offer'; variant: 'menu' | 'cards' | 'features'; title: string; intro?: string; items: { id: string; desc?: string; photo?: string }[] }
  | { kind: 'gallery'; variant: 'grid' | 'strip'; title?: string; photos: string[] }
  | { kind: 'reviews'; variant: 'quotes' | 'summary'; title: string; ids: string[] }
  | { kind: 'about'; variant: 'split' | 'statement'; title: string; body: string; photo?: string }
  | ({ kind: 'steps'; title: string; steps: { title: string; body: string }[] } & CtaCopy)
  | { kind: 'location'; variant: 'map' | 'card'; title: string; note?: string }
  | { kind: 'faq'; title: string; items: { q: string; a: string }[] }
  | ({ kind: 'cta'; variant: 'band' | 'card'; headline: string; sub?: string; action: Action } & CtaCopy);

export type HeroVariant = 'photo' | 'split' | 'stack' | 'type' | 'reel' | 'screen';

export type Plan = {
  v?: number; // 2: planned under the house style (old plans get its defaults when they render)
  theme: ThemeId;
  brand: string; // hex, one of the candidates (or the theme default when none)
  accent?: string; // hex: the one saturated accent (worked out from brand/candidates/theme when missing)
  frame?: Frame; // the photo framing device (the theme's when missing)
  title: string; // <title>
  description: string; // meta description
  hero: { variant: HeroVariant; eyebrow?: string; headline: string; accent?: string; sub: string; photo?: string; primary: Action; secondary?: Action } & CtaCopy;
  sections: Section[];
  whatsappText: string; // the pre-filled WhatsApp message
};

/** Slot limits (characters). Copy past a limit is cut at a word boundary and reported. */
export const LIMITS = { title: 60, description: 155, eyebrow: 42, headline: 58, accent: 24, sub: 150, sectionTitle: 44, intro: 160, desc: 96, body: 520, stepTitle: 30, stepBody: 110, note: 130, q: 80, a: 240, ctaHeadline: 60, ctaSub: 130, whatsappText: 120, label: 28, wa: 120 };

/** Which sections suit each kind of business, in a sensible default order. */
export const RECIPES: Record<Kind, Section['kind'][]> = {
  food: ['ticker', 'offer', 'gallery', 'steps', 'reviews', 'about', 'location', 'faq', 'cta'],
  beauty: ['ticker', 'gallery', 'offer', 'reviews', 'about', 'steps', 'location', 'faq', 'cta'],
  creative: ['ticker', 'gallery', 'offer', 'reviews', 'about', 'steps', 'faq', 'cta'],
  events: ['ticker', 'gallery', 'offer', 'reviews', 'steps', 'about', 'faq', 'cta'],
  health: ['strip', 'offer', 'about', 'reviews', 'location', 'faq', 'cta'],
  retail: ['ticker', 'strip', 'offer', 'gallery', 'reviews', 'steps', 'location', 'faq', 'cta'],
  professional: ['offer', 'about', 'reviews', 'steps', 'faq', 'location', 'cta'],
  other: ['ticker', 'strip', 'offer', 'gallery', 'reviews', 'about', 'location', 'faq', 'cta'],
};
/** Kinds whose page carries the moving band of what they sell under the hero (the house does on 6 of 8 sites). */
const TICKER_KINDS: Kind[] = ['food', 'beauty', 'creative', 'events', 'retail', 'other'];
/** Kinds sold by appointment: no "Get directions" button or "Closed now" chip in the hero. */
export const BY_APPOINTMENT: Kind[] = ['creative', 'beauty', 'events'];

/** The section catalogue, as the model reads it. */
export const CATALOGUE = `Sections (use each kind at most once; the hero always comes first and the footer is automatic):
- ticker: a moving band of what they sell (item names, from the facts) right under the hero. No fields. Use it for food, beauty, retail and creative businesses with 3+ items.
- strip: a row of quick facts under the hero (open now, area, Google rating, starting price). No fields. Only if at least two of hours/area/rating/prices are known.
- offer: what they sell. variant "menu" (big numbered index rows with the price and an order/book button on each, best for food and services), "cards" (product or service cards, optional photo each), "features" (3–4 big alternating photo + text rows, for services without prices). Fields: title, intro?, items[{id (from the facts item list), desc? (one line), photo? (photo id)}]. Prices are shown automatically from the facts; never write a price.
- gallery: variant "grid" (one big + several small) or "strip" (a swipeable row of tall photos). Fields: title?, photos[ids]. Use 4–8 good photos; never flyers or text-heavy images.
- reviews: variant "quotes" (2–3 big quote cards) or "summary" (the Google rating large, quotes beside). Fields: title, ids[review ids]. Quotes are shown word for word from the facts.
- about: variant "split" (photo + story) or "statement" (one big sentence + a short paragraph). Fields: title, body, photo?. Only facts from the sources; no invented years, awards, founders or numbers.
- steps: how to order, book or buy, 3–4 steps. Fields: title, steps[{title, body}], label? (the button's words), wa? (the WhatsApp message it opens). Base them on how the business actually works (WhatsApp, delivery, payment) per the facts.
- location: variant "map" (map, address, hours, directions) or "card" (address and hours on a coloured card, no map). Fields: title, note? (a landmark or parking tip from the facts). Only if an address is known.
- faq: 3–5 questions customers really ask, answered ONLY from the facts. Fields: title, items[{q, a}]. Skip if the facts can't answer at least 3.
- cta: the closing block, in huge type on the accent colour. variant "band" or "card". Fields: headline (short, names the owner or the thing: "Hungry? Message Aisha."), sub?, action ("whatsapp" | "call" | "book" | "menu"), label? (button words that name the thing, under 28 characters), wa? (the WhatsApp message it opens).
Hero variants: "reel" (the work IS the hero: a row of tall photo panels, one open; for photographers, make-up artists, designers, anyone whose photos are the product; needs 4+ good photos), "screen" (one tall photo in the theme's frame beside a big headline and a row of facts), "photo" (full-bleed photo with the headline over it; needs a strong landscape-friendly photo), "split" (text beside a photo), "stack" (huge headline, wide photo under it), "type" (no photo: big type on the dark ground; use when there are no good photos).
Hero fields beyond the headline: label? (the main button's words, under 28 characters, naming the thing: "Order what you see", "See packages & dates", "Book a shoot") and wa? (the WhatsApp message that button opens).
frame (optional, top level): how photos are framed, one per site: "polaroid" (taped prints with a handwritten caption: food, crafts), "arch" (an arch like a salon logo: hair, beauty, wellness), "viewfinder" (camera corner marks: film, photo, design), "none". Leave it out to use the theme's.
Actions: "whatsapp", "call", "directions", "menu" (jumps to the offer), "book" (opens WhatsApp with a booking message).`;

const cut = (s: string | undefined, n: number, path: string, notes: string[]) => {
  if (s === undefined || s === null) return s;
  const t = String(s).replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  notes.push(`${path} was ${t.length} characters (limit ${n}); cut`);
  const c = t.slice(0, n + 1);
  return (c.lastIndexOf(' ') > n * 0.6 ? c.slice(0, c.lastIndexOf(' ')) : t.slice(0, n)).replace(/[,;:\-–—]+$/, '');
};

/**
 * Checks the plan against the facts and the catalogue. Unknown ids are dropped, missing essentials
 * are filled from defaults, long copy is cut. Returns the plan that will render and what was fixed.
 */
export function validatePlan(raw: any, facts: Facts, photos: { id: string; kind: string; w?: number; quality?: number }[], candidates: string[]): { plan: Plan; notes: string[] } {
  const notes: string[] = [];
  const photoIds = new Set(photos.filter((p) => p.kind !== 'flyer' && p.kind !== 'logo').map((p) => p.id));
  const itemIds = new Set(facts.items.map((i) => i.id));
  const reviewIds = new Set(facts.reviews.map((r) => r.id));
  const theme: ThemeId = raw?.theme in THEMES ? raw.theme : 'atelier';
  if (raw?.theme !== theme) notes.push(`unknown theme "${raw?.theme}"; used atelier`);
  const brand = typeof raw?.brand === 'string' && /^#[0-9a-f]{6}$/i.test(raw.brand) ? raw.brand : candidates[0] ?? '#2E6B4F';
  const action = (a: any, d: Action): Action => (['whatsapp', 'call', 'directions', 'menu', 'book'].includes(a) ? a : d);
  const canChat = !!usableNumber(facts.country, facts.whatsapp, facts.phone);
  const h = raw?.hero ?? {};
  let heroVariant: HeroVariant = ['photo', 'split', 'stack', 'type', 'reel', 'screen'].includes(h.variant) ? h.variant : 'split';
  const heroPhoto = photoIds.has(h.photo) ? h.photo : undefined;
  if (heroVariant !== 'type' && !heroPhoto) { heroVariant = 'type'; notes.push('hero had no usable photo; switched to the type-only hero'); }
  if (heroVariant === 'reel' && reelPhotos(photos).length < 4) { heroVariant = 'split'; notes.push('the reel hero needs 4 good photos; used split'); }
  // with a real photo, the first screen leads with it (full-bleed or side by side, picked per business) instead of a
  // block of text with the picture pushed below: the stock AI-site look
  if (heroVariant === 'stack' && heroPhoto) heroVariant = [...facts.name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 2 ? 'photo' : 'split';
  const label = (x: any, path: string) => cut(typeof x === 'string' ? x.replace(/[!]+/g, '').trim() || undefined : undefined, LIMITS.label, path, notes);
  const waText = (x: any, path: string) => cut(typeof x === 'string' ? x : undefined, LIMITS.wa, path, notes);
  const plan: Plan = {
    v: 2, theme, brand,
    accent: typeof raw?.accent === 'string' && /^#[0-9a-f]{6}$/i.test(raw.accent) ? raw.accent : pickAccent(brand, candidates, THEMES[theme].accent),
    frame: FRAMES.includes(raw?.frame) ? raw.frame : undefined,
    title: cut(raw?.title, LIMITS.title, 'title', notes) || `${facts.name}${facts.area ? ` · ${facts.area}` : ''}`,
    description: cut(raw?.description, LIMITS.description, 'description', notes) || facts.offer.slice(0, LIMITS.description),
    hero: {
      variant: heroVariant, photo: heroPhoto,
      eyebrow: cut(typeof h.eyebrow === 'string' ? h.eyebrow.replace(/\s+[—–-]\s+/g, ' · ') : h.eyebrow, LIMITS.eyebrow, 'hero.eyebrow', notes),
      headline: cut(h.headline, LIMITS.headline, 'hero.headline', notes) || facts.name,
      accent: cut(h.accent, LIMITS.accent, 'hero.accent', notes),
      sub: cut(h.sub, LIMITS.sub, 'hero.sub', notes) || facts.offer,
      primary: action(h.primary, canChat ? 'whatsapp' : 'directions'),
      secondary: h.secondary ? action(h.secondary, 'call') : undefined,
      label: label(h.label, 'hero.label'), wa: waText(h.wa, 'hero.wa'),
    },
    sections: [],
    whatsappText: cut(raw?.whatsappText, LIMITS.whatsappText, 'whatsappText', notes) || `Hello ${facts.name}, I found you online and I'd like to make an enquiry.`,
  };
  if (plan.hero.accent && !plan.hero.headline.includes(plan.hero.accent)) plan.hero.accent = undefined;
  const seen = new Set<string>();
  for (const [i, s] of (Array.isArray(raw?.sections) ? raw.sections : []).entries()) {
    const k = s?.kind;
    if (!k || seen.has(k)) continue;
    const p = `sections[${i}]`;
    switch (k) {
      case 'strip': plan.sections.push({ kind: 'strip' }); break;
      case 'ticker': if (tickerWords(facts).length >= 3) plan.sections.push({ kind: 'ticker' }); else notes.push('fewer than 3 things to put in the ticker; dropped'); break;
      case 'offer': {
        const items = (s.items ?? []).filter((x: any) => itemIds.has(x?.id)).map((x: any, j: number) => ({ id: x.id, desc: cut(x.desc, LIMITS.desc, `${p}.items[${j}].desc`, notes), photo: photoIds.has(x.photo) ? x.photo : undefined }));
        if (!items.length && facts.items.length) items.push(...facts.items.slice(0, 8).map((x) => ({ id: x.id })));
        if (!items.length) { notes.push('offer section had no items from the facts; dropped'); break; }
        plan.sections.push({ kind: 'offer', variant: ['menu', 'cards', 'features'].includes(s.variant) ? s.variant : 'cards', title: cut(s.title, LIMITS.sectionTitle, `${p}.title`, notes) || 'What we offer', intro: cut(s.intro, LIMITS.intro, `${p}.intro`, notes), items });
        break;
      }
      case 'gallery': {
        const ph = (s.photos ?? []).filter((x: string) => photoIds.has(x) && x !== heroPhoto);
        if (ph.length < 3) { notes.push('gallery had fewer than 3 usable photos; dropped'); break; }
        plan.sections.push({ kind: 'gallery', variant: s.variant === 'strip' ? 'strip' : 'grid', title: cut(s.title, LIMITS.sectionTitle, `${p}.title`, notes), photos: ph.slice(0, 8) });
        break;
      }
      case 'reviews': {
        const ids = (s.ids ?? []).filter((x: string) => reviewIds.has(x));
        if (!ids.length) { notes.push('no real reviews to show; reviews section dropped'); break; }
        plan.sections.push({ kind: 'reviews', variant: s.variant === 'summary' && facts.rating ? 'summary' : 'quotes', title: cut(s.title, LIMITS.sectionTitle, `${p}.title`, notes) || 'What customers say', ids: ids.slice(0, 3) });
        break;
      }
      case 'about': {
        if (!s.body) break;
        plan.sections.push({ kind: 'about', variant: s.variant === 'statement' ? 'statement' : 'split', title: cut(s.title, LIMITS.sectionTitle, `${p}.title`, notes) || 'About us', body: cut(s.body, LIMITS.body, `${p}.body`, notes)!, photo: photoIds.has(s.photo) ? s.photo : undefined });
        break;
      }
      case 'steps': {
        const st = (s.steps ?? []).slice(0, 4).map((x: any, j: number) => ({ title: cut(x?.title, LIMITS.stepTitle, `${p}.steps[${j}].title`, notes) ?? '', body: cut(x?.body, LIMITS.stepBody, `${p}.steps[${j}].body`, notes) ?? '' })).filter((x: any) => x.title);
        if (st.length < 2) break;
        plan.sections.push({ kind: 'steps', title: cut(s.title, LIMITS.sectionTitle, `${p}.title`, notes) || 'How it works', steps: st, label: label(s.label, `${p}.label`), wa: waText(s.wa, `${p}.wa`) });
        break;
      }
      case 'location': {
        if (!facts.address) { notes.push('no address known; location section dropped'); break; }
        plan.sections.push({ kind: 'location', variant: s.variant === 'card' ? 'card' : 'map', title: cut(s.title, LIMITS.sectionTitle, `${p}.title`, notes) || 'Visit us', note: cut(s.note, LIMITS.note, `${p}.note`, notes) });
        break;
      }
      case 'faq': {
        const items = (s.items ?? []).slice(0, 6).map((x: any, j: number) => ({ q: cut(x?.q, LIMITS.q, `${p}.items[${j}].q`, notes) ?? '', a: cut(x?.a, LIMITS.a, `${p}.items[${j}].a`, notes) ?? '' })).filter((x: any) => x.q && x.a);
        if (items.length < 2) break;
        plan.sections.push({ kind: 'faq', title: cut(s.title, LIMITS.sectionTitle, `${p}.title`, notes) || 'Questions', items });
        break;
      }
      case 'cta': plan.sections.push({ kind: 'cta', variant: s.variant === 'card' ? 'card' : 'band', headline: cut(s.headline, LIMITS.ctaHeadline, `${p}.headline`, notes) || `Ready when you are`, sub: cut(s.sub, LIMITS.ctaSub, `${p}.sub`, notes), action: action(s.action, canChat ? 'whatsapp' : 'call'), label: label(s.label, `${p}.label`), wa: waText(s.wa, `${p}.wa`) }); break;
      default: notes.push(`unknown section "${k}" dropped`); continue;
    }
    seen.add(k);
  }
  if (!plan.sections.some((s) => s.kind === 'offer') && facts.items.length) plan.sections.unshift({ kind: 'offer', variant: facts.items.some((i) => i.price) ? 'menu' : 'cards', title: 'What we offer', items: facts.items.slice(0, 8).map((x) => ({ id: x.id })) });
  if (!plan.sections.some((s) => s.kind === 'cta')) plan.sections.push({ kind: 'cta', variant: 'band', headline: 'Ready when you are', action: canChat ? 'whatsapp' : 'call' });
  // their photos are the proof: three or more good ones the page doesn't show yet get a gallery, before where to find
  // them (a site with one picture on it reads as a template)
  const shown = new Set([plan.hero.photo, ...plan.sections.flatMap((s: any) => [s.photo, ...(s.photos ?? []), ...(s.items ?? []).map((i: any) => i.photo)])].filter(Boolean));
  const spare = photos.filter((p) => !['flyer', 'logo'].includes(p.kind) && !shown.has(p.id)).map((p) => p.id);
  if (spare.length >= 3 && !plan.sections.some((s) => s.kind === 'gallery')) {
    const at = plan.sections.findIndex((s) => s.kind === 'reviews' || s.kind === 'location' || s.kind === 'faq' || s.kind === 'cta');
    plan.sections.splice(at < 0 ? plan.sections.length : at, 0, { kind: 'gallery', variant: 'grid', title: facts.kind === 'food' ? 'From our kitchen' : 'Our work', photos: spare.slice(0, 8) });
  }
  // messages the owner pasted from their customers always make it on: up to two beside the Google reviews, or a
  // section of their own before the questions and the call to action
  const msgs = facts.reviews.filter((r) => r.source === 'message').map((r) => r.id);
  if (msgs.length) {
    const rs = plan.sections.find((s) => s.kind === 'reviews') as Extract<Section, { kind: 'reviews' }> | undefined;
    if (rs && !rs.ids.some((id) => msgs.includes(id))) { const take = Math.min(2, msgs.length); rs.ids = [...rs.ids.slice(0, Math.max(1, 3 - take)), ...msgs.slice(0, take)]; }
    else if (!rs) {
      const at = plan.sections.findIndex((s) => s.kind === 'faq' || s.kind === 'cta' || s.kind === 'location');
      plan.sections.splice(at < 0 ? plan.sections.length : at, 0, { kind: 'reviews', variant: 'quotes', title: 'What customers say', ids: msgs.slice(0, 3) });
    }
  }
  // plans written before the house style get its defaults (the ticker, the reel hero for work-led businesses)
  if (raw?.v !== 2) { plan.v = undefined; upgradePlan(plan, facts, photos); }
  else if (BY_APPOINTMENT.includes(facts.kind) && plan.hero.secondary === 'directions') plan.hero.secondary = undefined;
  return { plan, notes };
}

/** What the ticker band runs: the names of what they sell, from the facts (prices stripped), then their categories. */
export function tickerWords(f: Facts): string[] {
  const out: string[] = [], seen = new Set<string>();
  const add = (t?: string) => {
    const c = String(t ?? '').replace(/(?<=[a-z].*?)\s*[-–:|]?\s*(?:from\s+)?(?:[#₦]|NGN|N(?=\d))\s?\d.*$/i, '').replace(/[-–:|,.\s]+$/, '').replace(/\s+/g, ' ').trim();
    const k = c.toLowerCase();
    if (c.length < 2 || c.length > 34 || !/[a-z]/i.test(c) || seen.has(k)) return;
    seen.add(k); out.push(c);
  };
  for (const i of f.items) add(i.name);
  for (const i of f.items) add(i.category);
  return out.slice(0, 10);
}

/** Photos good enough to fill a tall hero panel: their own work, sharp, at least 500px wide. */
export function reelPhotos(photos: { id: string; kind: string; w?: number; quality?: number }[]) {
  return photos.filter((p) => ['people', 'work', 'product', 'food', 'other'].includes(p.kind) && (p.quality ?? 3) >= 3 && (p.w ?? 0) >= 500);
}

/**
 * House-style defaults for a plan that didn't choose them (every plan written before them, and fresh plans that
 * left them out): the ticker under the hero, the reel hero when the work is the product, no "Get directions" in the
 * hero of a business that works by appointment. Changes the plan in place and marks it as planned under the house style.
 */
export function upgradePlan(plan: Plan, facts: Facts, photos: { id: string; kind: string; w?: number; quality?: number }[]): Plan {
  if (plan.v === 2) return plan;
  if (TICKER_KINDS.includes(facts.kind) && !plan.sections.some((s) => s.kind === 'ticker') && tickerWords(facts).length >= 3) plan.sections.unshift({ kind: 'ticker' });
  const work = BY_APPOINTMENT.includes(facts.kind);
  if (work && ['photo', 'split', 'stack'].includes(plan.hero.variant) && plan.hero.photo && reelPhotos(photos).length >= 4 && photos.filter((p) => p.kind === 'people' || p.kind === 'work').length >= 4) plan.hero.variant = 'reel';
  if (work && plan.hero.secondary === 'directions') plan.hero.secondary = undefined;
  plan.v = 2;
  return plan;
}

/** A sensible plan from the facts alone: used in demo runs and whenever the model's plan is unusable. */
export function defaultPlan(f: Facts, photos: { id: string; kind: string; quality: number; w?: number }[], candidates: string[]): Plan {
  const good = photos.filter((p) => !['flyer', 'logo'].includes(p.kind)).sort((a, b) => b.quality - a.quality);
  const theme: ThemeId = ({ food: 'poster', beauty: 'salon', creative: 'reel', events: 'reel', health: 'clinic', retail: 'market', professional: 'clinic', other: 'atelier' } as const)[f.kind];
  const hero = good[0];
  const priced = f.items.some((i) => i.price);
  const where = [f.area, f.city].filter(Boolean).join(', ');
  const sections: Section[] = [];
  for (const k of RECIPES[f.kind]) {
    if (k === 'strip') sections.push({ kind: 'strip' });
    if (k === 'ticker' && tickerWords(f).length >= 3) sections.push({ kind: 'ticker' });
    if (k === 'offer' && f.items.length) sections.push({ kind: 'offer', variant: priced ? 'menu' : 'cards', title: f.kind === 'food' ? 'The menu' : priced ? 'Prices' : 'What we do', items: f.items.slice(0, 10).map((i) => ({ id: i.id })) });
    if (k === 'gallery' && good.length >= 4) sections.push({ kind: 'gallery', variant: 'grid', title: 'Recent work', photos: good.slice(1, 10).map((p) => p.id) });
    if (k === 'reviews' && f.reviews.length) sections.push({ kind: 'reviews', variant: f.rating ? 'summary' : 'quotes', title: 'What customers say', ids: f.reviews.slice(0, 3).map((r) => r.id) });
    if (k === 'location' && f.address) sections.push({ kind: 'location', variant: 'map', title: where ? `Find us in ${f.area ?? f.city}` : 'Find us', note: f.landmark });
  }
  sections.push({ kind: 'cta', variant: 'band', headline: usableNumber(f.country, f.whatsapp, f.phone) ? 'Message us on WhatsApp' : 'Get in touch', action: f.whatsapp ?? f.phone ? 'whatsapp' : 'call' });
  const work = BY_APPOINTMENT.includes(f.kind) && reelPhotos(photos).length >= 4;
  return {
    v: 2, theme, brand: candidates[0] ?? '#2E6B4F', accent: pickAccent(candidates[0], candidates, THEMES[theme].accent),
    title: `${f.name}${where ? ` · ${where}` : ''}`.slice(0, 60),
    description: f.offer.slice(0, 155),
    hero: { variant: hero ? (work ? 'reel' : 'split') : 'type', photo: hero?.id, eyebrow: [f.category, where].filter(Boolean).join(' · ').slice(0, 42) || undefined, headline: f.name, sub: f.offer.slice(0, 150), primary: f.whatsapp ?? f.phone ? (BY_APPOINTMENT.includes(f.kind) ? 'book' : 'whatsapp') : 'directions', secondary: f.items.length ? 'menu' : undefined },
    sections,
    whatsappText: `Hello ${f.name}, I found you online and I'd like to make an enquiry.`,
  };
}

/**
 * Products with no photo get the photo that shows them: an item and a photo match when the item's name shares a
 * word with what the vision model said the photo shows ("Beaded earrings" ↔ "beaded earrings on a gold stand").
 * A photo goes to one item only and never one already used in the hero or the about section. When most of a
 * shop's items end up with a photo, the price list becomes product cards (a catalogue sells better than a list).
 */
export function matchItemPhotos(plan: Plan, facts: Facts, photos: { id: string; kind: string; subject?: string; quality: number }[]): Plan {
  const offer = plan.sections.find((s) => s.kind === 'offer') as Extract<Section, { kind: 'offer' }> | undefined;
  if (!offer || !offer.items.length) return plan;
  const about = plan.sections.find((s) => s.kind === 'about') as Extract<Section, { kind: 'about' }> | undefined;
  const STOP = new Set(['and', 'the', 'for', 'with', 'our', 'your', 'from', 'set', 'pack', 'piece', 'pcs', 'size', 'small', 'large', 'big', 'new']);
  const words = (t: string) => new Set(t.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)).map((w) => w.replace(/(es|s)$/, '')));
  const taken = new Set([plan.hero.photo, about?.photo, ...offer.items.map((i) => i.photo)].filter((x): x is string => !!x));
  const usable = photos.filter((p) => !['flyer', 'logo'].includes(p.kind) && p.quality >= 3);
  for (const it of offer.items) {
    if (it.photo) continue;
    const item = facts.items.find((x) => x.id === it.id);
    if (!item) continue;
    const iw = words(item.name);
    let best: (typeof usable)[number] | undefined, score = 0;
    for (const p of usable) {
      if (taken.has(p.id)) continue;
      const pw = words(p.subject ?? ''), sc = [...iw].filter((w) => pw.has(w)).length;
      if (sc > score) { score = sc; best = p; }
    }
    if (best) { it.photo = best.id; taken.add(best.id); }
  }
  const pictured = offer.items.filter((i) => i.photo).length;
  if (offer.variant === 'menu' && ['retail', 'creative', 'beauty'].includes(facts.kind) && offer.items.length <= 9 && pictured >= Math.ceil(offer.items.length * 0.7)) offer.variant = 'cards';
  return plan;
}
