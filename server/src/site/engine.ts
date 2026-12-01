// The site engine: a plan + facts + photos in, one fast static page out. All design decisions live here
// (type scale, spacing, palette roles, section layouts, motion); the model only chose what goes where.
// Every phone number, price, address, hour and review is rendered from the facts, never from model text.
// The look follows the house style written up from the owner's hand-built client sites
// (submissions/house-style-websites.md): one loud accent, a two-size type scale, a ticker under the hero, big
// numbered index rows, one photo-framing device per site, blocks that alternate tone, a huge closer, and motion
// that only moves things (everything rests visible, with or without JavaScript).
import { linksIn, LINKS, type LinkId } from './links.ts';
import type { Facts, Photo } from './facts.ts';
import { e164, hoursLines, prettyPhone, priceValue, showPrice, telLink, usableNumber, waLink } from './facts.ts';
import { BY_APPOINTMENT, tickerWords, upgradePlan, type Action, type CtaCopy, type Plan, type Section } from './plan.ts';
import { THEMES, type Theme } from './themes.ts';
import { palette, pickAccent, type Palette } from './color.ts';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const TZ: Record<string, string> = { NG: 'Africa/Lagos', GH: 'Africa/Accra', KE: 'Africa/Nairobi', ZA: 'Africa/Johannesburg', EG: 'Africa/Cairo', GB: 'Europe/London', US: 'America/New_York' };

export const ICON = {
  whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12.04 2a9.9 9.9 0 0 0-8.48 15.02L2.5 21.5l4.6-1.2A9.9 9.9 0 1 0 12.04 2Zm5.8 14.07c-.24.68-1.4 1.3-1.93 1.35-.5.05-.97.23-3.28-.68-2.78-1.1-4.55-3.94-4.69-4.12-.13-.18-1.12-1.49-1.12-2.85s.71-2.02.97-2.3c.25-.27.55-.34.73-.34l.53.01c.17 0 .4-.06.62.48.24.55.8 1.92.87 2.06.07.14.11.3.02.48-.1.18-.14.3-.28.46-.14.16-.29.36-.41.48-.14.14-.28.29-.12.56.16.27.71 1.17 1.52 1.89 1.04.93 1.92 1.21 2.19 1.35.27.14.43.12.59-.07.16-.18.68-.8.86-1.07.18-.27.36-.23.61-.14.25.09 1.6.75 1.87.89.27.14.45.2.52.32.07.11.07.66-.17 1.33Z"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M5 4h3.5l1.5 4.5-2.2 1.4a11 11 0 0 0 6.3 6.3l1.4-2.2L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16 16 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4Z"/></svg>',
  pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m12 3.2 2.6 5.5 6 .7-4.5 4.1 1.2 5.9L12 16.5l-5.3 2.9 1.2-5.9-4.5-4.1 6-.7L12 3.2Z"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  tag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8-9 9-8-8Z"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M14 4c.4 2.6 2 4.2 4.6 4.5v3a8 8 0 0 1-4.6-1.5V15a5.5 5.5 0 1 1-5.5-5.5v3.1A2.4 2.4 0 1 0 11 15V4h3Z"/></svg>',
  fb: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M14 8.5h2.5V5H14a3.5 3.5 0 0 0-3.5 3.5V11H8v3.5h2.5V21H14v-6.5h2.5L17 11h-3V9a.5.5 0 0 1 .5-.5Z"/></svg>',
  bag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M5 8h14l-1.2 12H6.2L5 8Z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M9 10V7a3 3 0 0 1 6 0v3"/></svg>',
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 10h16M8.5 3.5v4m7-4v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  ticket: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M4 7.5h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4v-3Z"/><path d="M14 8v8" stroke="currentColor" stroke-width="1.8" stroke-dasharray="1.6 1.6"/></svg>',
  bank: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M3.5 9 12 4.5 20.5 9M5 9.5V17m4.7-7.5V17m4.6-7.5V17M19 9.5V17M3.5 19.5h17"/></svg>',
  out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h9v9M18 6 7 17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  ig: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="17.3" cy="6.7" r="1.1" fill="currentColor"/></svg>',
};
const stars = (n: number) => `<span class="stars" aria-label="${n} out of 5">${Array.from({ length: 5 }, (_, i) => `<i class="${i < Math.round(n) ? 'on' : ''}">${ICON.star}</i>`).join('')}</span>`;


export type Rendered = { html: string; llms: string; robots: string };
type Tone = 'base' | 'deep' | 'accent' | 'tint' | 'paper';

/** Each word in a mask, so the headline can rise word by word; the accent phrase keeps its colour (punctuation stays
 *  glued to its word, so a comma after the accent never wraps on its own). */
function maskWords(text: string, accent?: string): string {
  const a0 = accent && text.includes(accent) ? text.indexOf(accent) : -1, a1 = a0 < 0 ? -1 : a0 + accent!.length;
  let i = 0, out = '', last = 0;
  for (const m of text.matchAll(/\S+/g)) {
    const s0 = m.index!, s1 = s0 + m[0].length;
    out += esc(text.slice(last, s0));
    last = s1;
    const lo = Math.max(s0, a0), hi = Math.min(s1, a1);
    const inner = a0 >= 0 && lo < hi ? `${esc(text.slice(s0, lo))}<em>${esc(text.slice(lo, hi))}</em>${esc(text.slice(hi, s1))}` : esc(m[0]);
    out += `<span class="w"><i style="--i:${i++}">${inner}</i></span>`;
  }
  return out;
}

/** "since 2018", "est. 2015": a year the owner wrote about themselves, for the one handwritten note. */
const sinceNote = (f: Facts) => {
  const m = (f.sources ?? '').match(/\b(since|established|est\.?)\s+((?:19|20)\d\d)\b/i);
  return m ? `${m[1].toLowerCase().startsWith('est') ? 'est.' : 'since'} ${m[2]}` : undefined;
};

export function renderSite(plan0: Plan, f: Facts, photos: Photo[], opts: { url: string; year?: number; share?: string; candidates?: string[] }): Rendered {
  // plans saved before the house style render with its defaults (the stored plan itself is not changed)
  const plan: Plan = plan0.v === 2 ? plan0 : upgradePlan(structuredClone(plan0), f, photos);
  const t = THEMES[plan.theme] ?? THEMES.atelier;
  const accent = plan.accent ?? pickAccent(plan.brand, opts.candidates ?? [], t.accent);
  const pal = palette(accent, t.mode, t.action, t.paper);
  const frame = plan.frame ?? t.frame;
  const dark = t.mode === 'dark';
  const caps = !!t.display.caps;
  // a beauty or events business whose photos are mostly products (a perfume shop, a cosmetics store) sells, it doesn't book
  const nKind = (k: string) => photos.filter((p) => p.kind === k && p.quality >= 3).length;
  const SERVICE = /session|shoot|cut|braid|nail|lash|brow|make-?up|facial|massage|install|styl|wash|treatment|appointment|bridal|wax|pedicure|manicure|consult|class|hire|rental|decor|plann|cater|coverage/i;
  const SELLS_WORDS = /\b(shop|store|boutique|sell|sells|selling|stock|retail)\b|perfume|fragrance|cosmetic|products|accessor|jewel|bead/i;
  const shop = f.kind !== 'food' && f.kind !== 'retail' && (
    (nKind('product') >= 2 && nKind('product') > nKind('people') + nKind('work')) ||
    (nKind('people') + nKind('work') === 0 && f.items.length >= 2 && SELLS_WORDS.test(`${f.name} ${f.offer} ${f.category ?? ''}`) && !f.items.some((i) => SERVICE.test(i.name))));
  const work = BY_APPOINTMENT.includes(f.kind) && !shop;
  const ph = new Map(photos.map((p) => [p.id, p]));
  const item = new Map(f.items.map((i) => [i.id, i]));
  const review = new Map(f.reviews.map((r) => [r.id, r]));
  // only numbers someone can answer: a placeholder or a broken number gets no button, never an empty link
  const chat = usableNumber(f.country, f.whatsapp, f.phone), callNo = usableNumber(f.country, f.phone, f.whatsapp);
  const wa = (msg = plan.whatsappText) => waLink(chat, msg, f.country);
  const tel = telLink(callNo, f.country);
  const dir = f.mapsUrl ?? (f.address ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${f.name}, ${f.address}`)}` : undefined);
  const hasOffer = plan.sections.some((s) => s.kind === 'offer');
  const GROUP_ICON = { order: ICON.bag, shop: ICON.bag, book: ICON.cal, tickets: ICON.ticket } as const;
  const gets = (['order', 'book', 'tickets', 'shop'] as const).flatMap((g) => linksIn(f.links, g).map((l) => ({ ...l, g })));
  const getTitle = gets.length ? ({ order: 'Order online', book: 'Book online', tickets: 'Get tickets', shop: 'Shop online' } as const)[gets[0].g] : '';
  const getBtn = (l: (typeof gets)[number], cls: string) => `<a class="btn ${cls}" href="${esc(l.url)}" target="_blank" rel="noopener">${GROUP_ICON[l.g]}<span>${esc(l.cta)}</span></a>`;
  const getBand = gets.length ? `<div class="get rv"><p class="label">${esc(getTitle)}</p><div class="get-row">${gets.map((l) => getBtn(l, 'btn-plat')).join('')}</div></div>` : '';
  const bank = f.bank ? `<section id="pay" class="sect pay"><div class="wrap narrow"><div class="bankcard rv"><p class="label">${ICON.bank} Pay by bank transfer</p><p class="acct"><span class="acct-no" data-acct>${esc(f.bank.accountNumber.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3'))}</span><button class="copy" type="button" data-copy="${esc(f.bank.accountNumber)}">Copy</button></p><p class="acct-meta"><b>${esc(f.bank.accountName)}</b><span>${esc(f.bank.bank)}</span></p>${f.bank.note ? `<p class="muted">${esc(f.bank.note)}</p>` : ''}${chat ? `<p class="muted small">Send your proof of payment on <a href="${esc(wa(`Hello ${f.name}, I've just paid by transfer.`))}" target="_blank" rel="noopener">WhatsApp</a>.</p>` : ''}</div></div></section>` : '';
  const reviewLink = f.links?.review;
  const nt = f.notice;
  const ntHref = nt && !nt.closed ? (nt.link === 'order' && gets[0] ? gets[0].url : nt.link === 'whatsapp' && chat ? wa(`Hello ${f.name}, about "${nt.text}"`) : undefined) : undefined;
  const ntLabel = nt?.link === 'order' && gets[0] ? gets[0].cta : 'Ask on WhatsApp';
  const notice = nt ? `<div class="notice${nt.closed ? ' n-closed' : ''}" role="status" data-notice data-from="${esc(nt.from ?? '')}" data-until="${esc(nt.until ?? '')}"><div class="wrap"><span class="n-dot" aria-hidden="true"></span><p>${esc(nt.text)}</p>${ntHref ? `<a href="${esc(ntHref)}" target="_blank" rel="noopener">${esc(ntLabel)}<span aria-hidden="true"> →</span></a>` : ''}</div></div>` : '';
  const priced = f.items.some((i) => i.price);
  const showsWork = ['creative', 'beauty', 'events'].includes(f.kind);
  const sells = f.kind === 'food' || f.kind === 'retail' || shop;
  const verb = sells ? 'Order' : work || f.kind === 'health' ? 'Book' : 'Message';

  // ---------- layout rules that keep every site from looking generated
  // Businesses that sell how their work looks show the work first: the gallery goes right under the hero (and its ticker).
  let sections = plan.sections;
  const gi = sections.findIndex((x) => x.kind === 'gallery');
  if (showsWork && gi > 0) {
    let at = 0;
    while (at < gi && (sections[at].kind === 'strip' || sections[at].kind === 'ticker')) at++;
    if (gi > at) sections = [...sections.slice(0, at), sections[gi], ...sections.slice(at, gi), ...sections.slice(gi + 1)];
  }
  const hr = plan.hero;
  const heroPhoto0 = hr.photo;
  const aboutPhoto = (sections.find((x) => x.kind === 'about') as Extract<Section, { kind: 'about' }> | undefined)?.photo;
  // Service cards keep their photos only when each one is a distinct picture that belongs to that card:
  // most items have one, none repeats or reappears in the hero or about, and the work isn't shown in a
  // gallery anyway. Otherwise the services become numbered index rows and the photos go to the gallery.
  const offerSec = sections.find((x) => x.kind === 'offer') as Extract<Section, { kind: 'offer' }> | undefined;
  const cardPhotos = (() => {
    if (!offerSec || offerSec.variant !== 'cards') return false;
    const ps = offerSec.items.map((x) => x.photo).filter((x): x is string => !!x && ph.has(x));
    if (ps.length < Math.ceil(offerSec.items.length * 0.7) || new Set(ps).size !== ps.length) return false;
    if (ps.some((x) => x === heroPhoto0 || x === aboutPhoto)) return false;
    if (showsWork && gi >= 0) return false;
    return true;
  })();
  // the photo each item is shown with (a tag on that photo names the item: it came from the facts)
  const itemOfPhoto = new Map<string, string>();
  for (const x of offerSec?.items ?? []) if (x.photo && item.get(x.id)) itemOfPhoto.set(x.photo, item.get(x.id)!.name);
  const good = (p: Photo) => p.kind !== 'flyer' && p.kind !== 'logo' && p.quality >= 3;
  const used = new Set<string>([heroPhoto0, aboutPhoto, ...(cardPhotos && offerSec ? offerSec.items.map((x) => x.photo) : [])].filter((x): x is string => !!x));
  // the reel hero: the hero photo, then their best tall-enough work
  const reelIds = hr.variant === 'reel' ? [...new Set([heroPhoto0, ...photos.filter((p) => good(p) && p.w >= 500 && p.id !== aboutPhoto && ['people', 'work', 'product', 'food', 'other'].includes(p.kind)).sort((a, b) => b.quality - a.quality || b.w - a.w).map((p) => p.id)].filter((x): x is string => !!x && ph.has(x)))].slice(0, 6) : [];
  reelIds.forEach((id) => used.add(id));
  // a polaroid collage takes two more prints beside the hero photo
  const collageIds = hr.variant === 'split' && frame === 'polaroid' ? photos.filter((p) => good(p) && !used.has(p.id) && (p.kind === 'food' || p.kind === 'product' || p.kind === 'people' || p.kind === 'work')).sort((a, b) => b.quality - a.quality).slice(0, 2).map((p) => p.id) : [];
  collageIds.forEach((id) => used.add(id));
  const spare = photos.filter((p) => !used.has(p.id) && good(p)).sort((a, b) => b.quality - a.quality).map((p) => p.id);

  const actionHref = (a: Action, c?: CtaCopy) => a === 'whatsapp' ? wa(c?.wa) : a === 'book' ? wa(c?.wa ?? `Hello ${f.name}, I'd like to book.`) : a === 'call' ? tel : a === 'directions' ? dir : hasOffer ? '#offer' : undefined;
  const ACTION_LABEL: Record<Action, string> = { whatsapp: verb === 'Message' ? 'Chat on WhatsApp' : `${verb} on WhatsApp`, book: verb === 'Order' ? 'Order on WhatsApp' : 'Book on WhatsApp', call: 'Call us', directions: 'Get directions', menu: f.kind === 'food' ? 'See the menu' : priced ? 'See prices' : sells ? 'See what we sell' : 'See services' };
  const ACTION_ICON: Record<Action, string> = { whatsapp: ICON.whatsapp, book: ICON.whatsapp, call: ICON.phone, directions: ICON.pin, menu: ICON.arrow };
  const btn = (a: Action, cls = 'btn-primary', c?: CtaCopy) => { const h = actionHref(a, c); return h ? `<a class="btn ${cls}" href="${esc(h)}"${/^https?:/.test(h) ? ' target="_blank" rel="noopener"' : ''}>${a === 'menu' ? '' : ACTION_ICON[a]}<span>${esc(c?.label ?? ACTION_LABEL[a])}</span>${a === 'menu' ? `<span class="arr" aria-hidden="true">${caps ? '→' : '↓'}</span>` : ''}</a>` : ''; };
  const link = (a: Action, c?: CtaCopy) => { const h = actionHref(a, c); return h ? `<a class="tlink" href="${esc(h)}"${/^https?:/.test(h) ? ' target="_blank" rel="noopener"' : ''}>${esc(c?.label ?? (a === 'whatsapp' ? 'Or just chat on WhatsApp' : ACTION_LABEL[a]))}</a>` : ''; };
  // eager: 'high' for the first thing on screen; true for photos that are on screen at load but not the main one
  // (the reel's other panels flashed black when lazy); false for everything further down.
  const img = (id: string | undefined, sizes: string, cls = '', eager: boolean | 'high' = false) => {
    const p = id ? ph.get(id) : undefined;
    if (!p) return '';
    const pos = { top: '50% 20%', bottom: '50% 80%', left: '25% 50%', right: '75% 50%', center: '50% 50%' }[p.focus ?? 'center'];
    return `<img class="${cls}" src="${esc(p.file)}" alt="${esc(p.subject || f.name)}" width="${p.w}" height="${p.h}" sizes="${sizes}" style="object-position:${pos}"${eager === 'high' ? ' fetchpriority="high"' : eager ? '' : ' loading="lazy" decoding="async"'}>`;
  };
  const where = [f.area, f.city].filter(Boolean).join(', ');
  /** One photo in the site's framing device. */
  const framed = (id: string | undefined, sizes: string, o: { eager?: boolean | 'high'; cls?: string; caption?: string; r?: number; fr?: typeof frame } = {}) => {
    const p = id ? ph.get(id) : undefined;
    if (!p) return '';
    const fr = o.fr ?? frame;
    const im = img(id, sizes, '', o.eager ?? false);
    if (fr === 'polaroid') return `<figure class="pol ${o.cls ?? ''}" style="--r:${o.r ?? 2.5}deg">${im}${o.caption ? `<figcaption>${esc(o.caption)}</figcaption>` : ''}</figure>`;
    if (fr === 'arch') return `<figure class="arch ${o.cls ?? ''}">${im}</figure>`;
    if (fr === 'viewfinder') {
      const ratio = '4:5'; // the frame always shows the photo at 4:5 (.vf img), so the label says what you see
      return `<figure class="vf ${o.cls ?? ''}">${im}<i class="c1"></i><i class="c2"></i><i class="c3"></i><i class="c4"></i><span class="tc tc-t"><span><b class="rec"></b>${esc(f.name.slice(0, 22))}</span><span>${ratio}</span></span><span class="tc tc-b"><span>${esc((f.city ?? f.area ?? '').slice(0, 18))}</span><span>${f.instagram ? `@${esc(f.instagram.replace(/^@/, '').slice(0, 20))}` : ''}</span></span></figure>`;
    }
    return `<figure class="plain ${o.cls ?? ''}">${im}</figure>`;
  };
  const label = (s?: string) => (s ? `<p class="label">${esc(s)}</p>` : '');
  const h = (lvl: 1 | 2 | 3, text: string, accentText?: string, cls = '') => {
    const inner = accentText && text.includes(accentText) ? esc(text).replace(esc(accentText), `<em>${esc(accentText)}</em>`) : esc(text);
    return `<h${lvl} class="${cls}">${inner}</h${lvl}>`;
  };
  /** A section head: the title on the left, a short line on the right, both on one baseline. */
  const head = (title: string, side = '') => `<header class="sect-head rv">${h(2, title)}${side ? `<div class="sh-side">${side}</div>` : ''}</header>`;

  // ---------- quick facts
  const minPrice = f.items.map((i) => ({ i, v: priceValue(i.price) })).filter((x) => x.v).sort((a, b) => a.v! - b.v!)[0];
  const facts: string[] = [];
  if (f.hours && !work) facts.push(`<li>${ICON.clock}<span><b data-open>Opening hours</b><small data-next>${esc(hoursLines(f.hours).slice(0, 1).map((l) => `${l.days} ${l.time}`).join(''))}</small></span></li>`);
  if (where) {
    const same = (x?: string) => !!x && x.toLowerCase().replace(/[^a-z0-9]/g, '') === where.toLowerCase().replace(/[^a-z0-9]/g, '');
    const sub = [f.landmark, f.delivery?.slice(0, 60)].find((x) => x && !same(x)) ?? (f.address ? 'Find us on the map' : work ? 'Bookings by message' : '');
    facts.push(`<li>${ICON.pin}<span><b>${esc(where)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></li>`);
  }
  if (f.rating && f.ratingCount) facts.push(`<li>${ICON.star}<span><b>${f.rating.toFixed(1)} on Google</b><small>${f.ratingCount} review${f.ratingCount === 1 ? '' : 's'}</small></span></li>`);
  if (minPrice) facts.push(`<li>${ICON.tag}<span><b>From ${esc(showPrice(minPrice.i.price!, f.country).replace(/^from /, ''))}</b><small>${esc(minPrice.i.name)}</small></span></li>`);
  // the big-number facts row in a work-led hero (macimagen .facts): only numbers the facts give
  const bigFacts: string[] = [];
  if (f.rating && f.ratingCount) bigFacts.push(`<li><b>${f.rating.toFixed(1)}</b><span>${f.ratingCount} Google reviews</span></li>`);
  if (minPrice) bigFacts.push(`<li><b>${esc(showPrice(minPrice.i.price!, f.country).replace(/^from /, ''))}</b><span>from, ${esc(minPrice.i.name.slice(0, 28))}</span></li>`);
  if (f.items.length >= 3) bigFacts.push(`<li><b>${f.items.length}</b><span>${f.kind === 'food' ? 'dishes on the menu' : work ? 'services' : 'things to choose from'}</span></li>`);
  if (where && bigFacts.length < 3) bigFacts.push(`<li><b>${esc((f.area ?? f.city)!.slice(0, 16))}</b><span>${esc(f.area && f.city ? f.city : 'where we are')}</span></li>`);
  const factsRow = bigFacts.length >= 2 && (f.rating || minPrice) ? `<ul class="hero-facts">${bigFacts.slice(0, 3).join('')}</ul>` : '';

  // ---------- tone rhythm: blocks alternate ground, dark and accent; never two dark ones in a row
  const tones: Tone[] = sections.map((s) => s.kind === 'gallery' ? (dark ? 'base' : 'deep') : s.kind === 'reviews' ? (dark ? 'deep' : 'tint') : 'base');
  const mid = sections.findIndex((s, i) => i > 0 && (s.kind === 'steps' || (s.kind === 'about' && s.variant === 'statement')));
  if (mid > 0) tones[mid] = 'accent';
  else { const ab = sections.findIndex((s, i) => i > 0 && s.kind === 'about'); if (ab > 0) tones[ab] = dark ? 'paper' : 'deep'; }
  sections.forEach((s, i) => { if (s.kind === 'cta') tones[i] = tones[i - 1] === 'accent' || (i > 0 && sections[i - 1].kind === 'ticker') ? 'deep' : 'accent'; });
  for (let i = 1; i < tones.length; i++) if (tones[i] !== 'base' && tones[i] === tones[i - 1] && sections[i].kind !== 'cta') tones[i] = 'base';
  const toneCls = (i: number) => (tones[i] && tones[i] !== 'base' ? ` tone-${tones[i]}` : '');

  // ---------- sections
  const lbGroups = { n: 0 };
  const section = (s: Section, i: number): string => {
    const tc = toneCls(i);
    switch (s.kind) {
      case 'ticker': {
        const words = tickerWords(f);
        if (words.length < 3) return '';
        const run: string[] = [];
        while (run.length < 10) run.push(...words);
        const ul = (hidden: boolean) => `<ul${hidden ? ' aria-hidden="true"' : ''}>${run.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`;
        return `<section class="ticker" aria-label="${esc(f.kind === 'food' ? 'On the menu' : 'What we do')}"><div class="track">${ul(false)}${ul(true)}</div></section>`;
      }
      case 'strip': {
        // when the hero already shows the big numbers (rating, starting price), the strip keeps only what the hero doesn't
        const heroHasFacts = !!factsRow && ((hr.variant === 'reel' && reelIds.length >= 3) || work);
        const left = heroHasFacts ? facts.filter((x) => !x.includes('on Google</b>') && !x.includes('<b>From ')) : facts;
        return left.length >= 2 ? `<section class="strip${tc}" aria-label="Quick facts"><ul class="wrap">${left.join('')}</ul></section>` : '';
      }
      case 'offer': {
        const rows = s.items.map((x) => ({ ...x, it: item.get(x.id)! })).filter((x) => x.it);
        const price = (p?: string) => (p ? `<span class="price">${esc(showPrice(p, f.country))}</span>` : '');
        const msg = (it: { name: string; price?: string }) => `Hello ${f.name}, I'd like to ${verb === 'Order' ? 'order' : 'book'}: ${it.name}${it.price ? ` (${showPrice(it.price, f.country)})` : ''}`;
        // food and shops build one order from the list (one WhatsApp message); services book each row
        const cart = sells && !!chat && rows.length >= 2;
        const ask = (it: { name: string; price?: string }) => !chat ? '' : cart
          ? `<a class="add" href="${esc(wa(msg(it)))}" target="_blank" rel="noopener" data-add="${esc(it.name)}" data-price="${esc(it.price ? showPrice(it.price, f.country) : '')}" aria-label="Add ${esc(it.name)} to your order"><span class="plus-i" aria-hidden="true">+</span><span>Add</span></a>`
          : `<a class="ask" href="${esc(wa(msg(it)))}" target="_blank" rel="noopener" aria-label="${verb === 'Order' ? 'Order' : 'Book'} ${esc(it.name)} on WhatsApp"><span>${verb === 'Order' ? 'Order' : 'Book'}</span><span aria-hidden="true">→</span></a>`;
        let body = '';
        const desc = (r: (typeof rows)[number]) => r.desc || r.it.note;
        if (s.variant === 'features') {
          body = `<div class="features">${rows.slice(0, 4).map((r, j) => `<article class="feature rv${j % 2 ? ' flip' : ''}">${r.photo ? `<div class="feature-img tile">${img(r.photo, '(min-width: 900px) 50vw, 100vw')}</div>` : ''}<div class="feature-text"><span class="num">${String(j + 1).padStart(2, '0')}</span><h3>${esc(r.it.name)}</h3>${desc(r) ? `<p>${esc(desc(r))}</p>` : ''}<p class="feature-end">${price(r.it.price)}${ask(r.it)}</p></div></article>`).join('')}${rows.length > 4 ? `<ol class="rows rows-more" start="5">${rows.slice(4).map((r, j) => row(r, j + 4)).join('')}</ol>` : ''}</div>`;
        } else if (cardPhotos) {
          const cols = [3, 4, 2].find((c) => rows.length % c === 0) ?? 3;
          body = `<div class="cards cols-${cols}">${rows.map((r) => `<article class="card rv">${r.photo ? `<div class="card-img tile">${img(r.photo, '(min-width: 900px) 33vw, 100vw')}</div>` : ''}<div class="card-body"><h3>${esc(r.it.name)}</h3>${desc(r) ? `<p>${esc(desc(r))}</p>` : ''}<div class="card-foot">${price(r.it.price)}${ask(r.it)}</div></div></article>`).join('')}</div>`;
        } else {
          let cats = [...new Set(rows.map((r) => r.it.category ?? ''))];
          // a heading over every single item is padding, not structure: group only when some group has two or more
          if (cats.length === rows.length) { rows.forEach((r) => { r.it = { ...r.it, category: '' }; }); cats = ['']; }
          let n = 0;
          body = cats.map((c) => `${c && cats.length > 1 ? `<h3 class="row-cat rv">${esc(c)}</h3>` : ''}<ol class="rows${rows.some((r) => r.it.name.length > 24) ? ' rows-long' : ''}">${rows.filter((r) => (r.it.category ?? '') === c).map((r) => row(r, n++)).join('')}</ol>`).join('');
        }
        function row(r: (typeof rows)[number], j: number) {
          const thumb = r.photo && ph.get(r.photo) ? ph.get(r.photo)!.file : undefined;
          return `<li class="row rv"${thumb ? ` data-peek="${esc(thumb)}"` : ''}><span class="n">${String(j + 1).padStart(2, '0')}</span><div class="row-main"><h3 class="nm">${esc(r.it.name)}</h3>${desc(r) ? `<p class="ds">${esc(desc(r))}</p>` : ''}</div><div class="row-end">${price(r.it.price)}${ask(r.it)}</div>${thumb ? `<span class="thumb">${img(r.photo, '96px')}</span>` : ''}</li>`;
        }
        const side = s.intro ? `<p class="lede">${esc(s.intro)}</p>` : cart ? `<p class="lede">Add what you want, then send the list to ${esc(f.name)} on WhatsApp in one message.</p>` : '';
        return `<section id="offer" class="sect offer offer-${s.variant}${tc}"><div class="wrap">${head(s.title, side)}${body}${getBand || (chat && !cart ? `<p class="offer-cta rv">${btn('whatsapp', 'btn-primary')}</p>` : '')}</div></section>`;
      }
      case 'gallery': {
        const own = [...new Set(s.photos.filter((id) => ph.has(id) && !used.has(id)))];
        const pool = [...own, ...spare.filter((id) => !own.includes(id))].slice(0, 12);
        if (pool.length < 3) return '';
        const g = `g${++lbGroups.n}`;
        const tag = (id: string) => (itemOfPhoto.get(id) ? `<span class="tag">${esc(itemOfPhoto.get(id))}</span>` : '');
        const more = f.instagram ? `<a class="tlink ig" href="https://instagram.com/${esc(f.instagram.replace(/^@/, ''))}" target="_blank" rel="noopener">${ICON.ig}<span>More on Instagram @${esc(f.instagram.replace(/^@/, ''))}</span></a>` : '';
        const title = s.title || (showsWork ? 'Recent work' : f.kind === 'food' ? 'From the kitchen' : 'A closer look');
        if (s.variant === 'strip' || showsWork) {
          // a sideways row of prints at their true shape, bleeding to the page edge
          const ids = pool;
          return `<section id="work" class="sect gallery gallery-strip${tc}"><div class="wrap">${head(title, more)}</div><div class="prints bleed" data-strip>${ids.map((id, j) => { const p = ph.get(id)!; return `<a class="print tile rv" href="${esc(p.file)}" data-lb="${g}" data-cap="${esc(itemOfPhoto.get(id) ?? '')}" style="--ar:${(p.w / p.h).toFixed(3)}">${img(id, '(min-width: 900px) 40vw, 80vw')}${tag(id)}<span class="cnt">${String(j + 1).padStart(2, '0')}/${String(ids.length).padStart(2, '0')}</span></a>`; }).join('')}</div><div class="wrap strip-nav"><button type="button" class="arrow" data-dir="-1" aria-label="Previous photos">←</button><button type="button" class="arrow" data-dir="1" aria-label="Next photos">→</button></div></section>`;
        }
        const n = [12, 8, 6, 4, 3].find((k) => pool.length >= k)!;
        const ids = pool.slice(0, n);
        return `<section id="work" class="sect gallery gallery-grid${tc}"><div class="wrap">${head(title, more)}<div class="grid4 c${n % 4 === 0 ? 4 : 3}${n === 3 ? ' g3' : ''}">${ids.map((id, j) => `<a class="tile rv" href="${esc(ph.get(id)!.file)}" data-lb="${g}" data-cap="${esc(itemOfPhoto.get(id) ?? '')}">${img(id, j === 0 && n === 3 ? '(min-width: 900px) 33vw, 100vw' : '(min-width: 900px) 25vw, 50vw')}${tag(id)}</a>`).join('')}</div></div></section>`;
      }
      case 'reviews': {
        const rs = s.ids.map((id) => review.get(id)!).filter(Boolean);
        const quotes = rs.map((r) => `<figure class="quote rv"><blockquote>${esc(r.text)}</blockquote><figcaption>${r.source === 'message' ? '' : stars(r.rating)}<span><b>${esc(r.who)}</b> · ${r.source === 'message' ? 'Customer message' : 'Google review'}</span></figcaption></figure>`).join('');
        const cta = reviewLink ? `<p class="review-cta rv"><a class="tlink" href="${esc(reviewLink)}" target="_blank" rel="noopener">Review us on Google</a></p>` : '';
        if (s.variant === 'summary' && f.rating) return `<section id="reviews" class="sect reviews reviews-summary${tc}"><div class="wrap"><div class="score rv"><p class="label">${esc(s.title)}</p><p class="big">${f.rating.toFixed(1)}</p>${stars(f.rating)}<p class="muted">from ${f.ratingCount} Google review${f.ratingCount === 1 ? '' : 's'}</p>${cta}</div><div class="quotes">${quotes}</div></div></section>`;
        return `<section id="reviews" class="sect reviews${tc}"><div class="wrap">${head(s.title, f.rating && f.ratingCount ? `<p class="lede rating">${stars(f.rating)} <b>${f.rating.toFixed(1)}</b> from ${f.ratingCount} Google reviews</p>` : '')}<div class="quotes q${Math.min(rs.length, 3)}">${quotes}</div>${cta}</div></section>`;
      }
      case 'about': {
        if (s.variant === 'statement') {
          const [first, ...rest] = s.body.split(/(?<=[.!?])\s+/);
          return `<section class="sect about about-statement${tc}"><div class="wrap rv">${label(s.title)}<p class="statement">${esc(first)}</p>${rest.length ? `<p class="lede">${esc(rest.join(' '))}</p>` : ''}</div></section>`;
        }
        return `<section class="sect about about-split${tc}"><div class="wrap two">${s.photo ? `<div class="about-img rv">${framed(s.photo, '(min-width: 900px) 45vw, 100vw', { r: -2 })}</div>` : ''}<div class="about-text rv">${h(2, s.title)}${s.body.split(/\n+/).map((p) => `<p>${esc(p)}</p>`).join('')}</div></div></section>`;
      }
      case 'steps':
        return `<section class="sect steps${tc}"><div class="wrap">${head(s.title)}<ol class="step-list n${Math.min(s.steps.length, 4)}">${s.steps.map((st, j) => `<li class="rv" style="--d:${j * 0.12}s"><i class="sn" aria-hidden="true">${String(j + 1).padStart(2, '0')}</i><h3>${esc(st.title)}</h3><p>${esc(st.body)}</p></li>`).join('')}</ol>${chat ? `<p class="steps-cta rv">${btn('whatsapp', 'btn-primary', { label: s.label, wa: s.wa })}</p>` : ''}</div></section>`;
      case 'location': {
        const lines = f.hours ? hoursLines(f.hours) : [];
        const flat = (x?: string) => (x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const note = s.note && !flat(s.note).includes(flat(f.address)) && !flat(f.address).includes(flat(s.note)) ? s.note : undefined;
        const place = [f.area, f.city].filter((x) => x && !flat(f.address).includes(flat(x))).join(', ');
        const info = `<div class="loc-info rv">${h(2, s.title)}<p class="addr">${ICON.pin}<span>${esc(f.address)}</span></p>${place ? `<p class="muted">${esc(place)}</p>` : ''}${note ? `<p class="muted">${esc(note)}</p>` : ''}${lines.length ? `<table class="hours"><caption class="label">Opening hours</caption>${lines.map((l) => `<tr><th scope="row">${esc(l.days)}</th><td>${esc(l.time)}</td></tr>`).join('')}</table>` : f.hoursText ? `<p class="muted">${esc(f.hoursText)}</p>` : ''}<p class="btns">${dir ? `<a class="btn btn-primary" href="${esc(dir)}" target="_blank" rel="noopener">${ICON.pin}<span>Get directions</span></a>` : ''}${tel ? `<a class="btn btn-ghost" href="${esc(tel)}">${ICON.phone}<span>${esc(prettyPhone(callNo, f.country))}</span></a>` : ''}</p></div>`;
        if (s.variant === 'card') return `<section id="visit" class="sect location location-card${tc}"><div class="wrap">${info}</div></section>`;
        const card = `<span class="mc-grid" aria-hidden="true"></span><span class="mc-pin" aria-hidden="true"></span><span class="mc-label"><b>${esc(f.name)}</b><span>${esc([f.address, f.area].filter(Boolean).join(', ').slice(0, 48))}</span></span>${dir ? '<span class="mc-open">Open in Google Maps ↗</span>' : ''}`;
        return `<section id="visit" class="sect location location-map${tc}"><div class="wrap two">${info}${dir ? `<a class="map mapcard rv" href="${esc(dir)}" target="_blank" rel="noopener" aria-label="Open ${esc(f.name)} in Google Maps">${card}</a>` : `<div class="map mapcard rv">${card}</div>`}</div></section>`;
      }
      case 'faq':
        return `<section class="sect faq${tc}"><div class="wrap faq-in"><div class="faq-head rv">${h(2, s.title)}${chat ? `<p class="muted">Anything else? <a class="tlink" href="${esc(wa(`Hello ${f.name}, I have a question.`))}" target="_blank" rel="noopener">Ask on WhatsApp</a></p>` : ''}</div><div class="faq-list">${s.items.map((q) => `<details class="rv"><summary>${esc(q.q)}<span class="plus" aria-hidden="true"></span></summary><p>${esc(q.a)}</p></details>`).join('')}</div></div></section>`;
      case 'cta': {
        const second = s.action !== 'call' && tel ? `<a class="tlink" href="${esc(tel)}">Or call ${esc(prettyPhone(callNo, f.country))}</a>` : s.action === 'call' && chat ? link('whatsapp') : '';
        return `<section class="closer${tc}" id="contact"><div class="wrap rv"><h2 class="closer-h">${esc(s.headline)}</h2><div class="closer-side">${s.sub ? `<p>${esc(s.sub)}</p>` : ''}<p class="btns">${btn(s.action, 'btn-primary', { label: s.label, wa: s.wa })}${second}</p></div></div></section>`;
      }
    }
  };

  // ---------- header: sticky, the wordmark with one accent character, a short CTA that stays on phones
  const words = f.name.trim().split(/\s+/);
  const wordmark = caps && words.length >= 2 ? `${esc(words.slice(0, -1).join(' '))} <span class="acc">${esc(words.at(-1))}</span>` : `${esc(f.name)}${/[.!?]$/.test(f.name) ? '' : '<span class="acc">.</span>'}`;
  const shortCta = chat ? `<a class="btn btn-small btn-primary" href="${esc(actionHref(hr.primary === 'book' ? 'book' : 'whatsapp', hr) ?? wa())}" target="_blank" rel="noopener">${ICON.whatsapp}<span>${verb}<span class="wide"> on WhatsApp</span></span></a>` : tel ? `<a class="btn btn-small btn-primary" href="${esc(tel)}">${ICON.phone}<span>Call</span></a>` : '';
  const onPhoto = hr.variant === 'photo';
  const nav = `<nav class="top${onPhoto ? ' on-photo' : ''}" data-top><div class="wrap top-in"><a class="brand" href="#top">${f.logo ? `<img class="brand-logo" src="${esc(f.logo)}" alt="" width="40" height="40">` : ''}<span${f.name.length > 18 ? ' class="long"' : ''}>${wordmark}</span></a><div class="top-links">${showsWork && gi >= 0 ? '<a href="#work">Work</a>' : ''}${hasOffer ? `<a href="#offer">${f.kind === 'food' ? 'Menu' : priced ? 'Prices' : 'Services'}</a>` : ''}${plan.sections.some((s) => s.kind === 'reviews') ? '<a href="#reviews">Reviews</a>' : ''}${plan.sections.some((s) => s.kind === 'location') ? '<a href="#visit">Visit</a>' : ''}${shortCta}</div></div></nav>`;

  // ---------- hero
  const showHours = !!f.hours && !work;
  const secondary = gets[0] ? getBtn(gets[0], 'btn-ghost') : hr.secondary ? link(hr.secondary) : '';
  const heroBtns = `<p class="btns hero-btns">${btn(hr.primary, 'btn-primary', hr)}${secondary}</p>`;
  const h1 = `<h1 class="hero-h">${maskWords(hr.headline, hr.accent)}</h1>`;
  const heroText = `${hr.eyebrow ? `<p class="label hero-eyebrow"><span class="dot" aria-hidden="true"></span>${esc(hr.eyebrow)}</p>` : ''}${h1}<p class="hero-sub">${esc(hr.sub)}</p>${heroBtns}${work && factsRow ? factsRow : showHours ? '<p class="hero-open" data-open-pill hidden></p>' : ''}`;
  const note = (t.hand && frame === 'polaroid') ? sinceNote(f) : undefined;
  const badgeText = `${verb.toUpperCase()} ${chat ? 'ON WHATSAPP' : 'NOW'} · ${f.name.toUpperCase().slice(0, 26)} · `;
  const badge = (frame === 'polaroid' && (chat || hasOffer)) ? `<a class="badge" href="${hasOffer ? '#offer' : esc(wa())}" aria-label="${esc(hasOffer ? ACTION_LABEL.menu : ACTION_LABEL.whatsapp)}"><span class="badge-disc"></span><svg viewBox="0 0 200 200" aria-hidden="true"><defs><path id="bc" d="M100,100 m-74,0 a74,74 0 1,1 148,0 a74,74 0 1,1 -148,0"/></defs><text><textPath href="#bc" textLength="460">${esc(badgeText.repeat(badgeText.length > 30 ? 1 : 2))}</textPath></text></svg><span class="core">${hasOffer ? '↓' : '→'}</span></a>` : '';
  let hero: string;
  if (hr.variant === 'reel' && reelIds.length >= 3) {
    const panels = reelIds.map((id, j) => { const nm = itemOfPhoto.get(id); return `<figure class="panel${j === 0 ? ' on' : ''}" data-panel tabindex="0" aria-label="${esc(nm ?? `Photo ${j + 1} of ${reelIds.length}`)}">${img(id, j === 0 ? '(min-width: 900px) 62vw, 100vw' : '(min-width: 900px) 40vw, 100vw', '', j === 0 ? 'high' : true)}<span class="spine"><b>${esc(nm ?? String(j + 1).padStart(2, '0'))}</b><span class="pl" aria-hidden="true">+</span></span><figcaption class="panel-cap"><span class="label">${String(j + 1).padStart(2, '0')} / ${String(reelIds.length).padStart(2, '0')}${nm ? '' : ` · ${esc(f.name)}`}</span>${nm ? `<b class="panel-nm">${esc(nm)}</b>` : ''}</figcaption></figure>`; }).join('');
    hero = `<header id="top" class="hero hero-reel"><div class="reel bleed" data-reel>${panels}</div><div class="wrap reel-text"><div class="reel-main">${hr.eyebrow ? `<p class="label hero-eyebrow"><span class="dot" aria-hidden="true"></span>${esc(hr.eyebrow)}</p>` : ''}${h1}</div><div class="reel-side"><p class="hero-sub">${esc(hr.sub)}</p>${heroBtns}</div></div>${factsRow ? `<div class="wrap">${factsRow}</div>` : ''}</header>`;
  } else if (hr.variant === 'photo') {
    hero = `<header id="top" class="hero hero-photo">${img(hr.photo, '100vw', 'hero-bg', 'high')}<div class="scrim"></div><div class="wrap hero-in">${heroText}</div></header>`;
  } else if (hr.variant === 'split' || hr.variant === 'screen' || hr.variant === 'reel') {
    const fr = hr.variant === 'screen' && frame === 'none' ? 'viewfinder' : frame;
    const visual = fr === 'polaroid'
      ? `<div class="collage${collageIds.length ? '' : ' solo'}">${framed(hr.photo, '(min-width: 900px) 30vw, 70vw', { eager: 'high', cls: 'p0', r: 2.5, caption: itemOfPhoto.get(hr.photo!), fr })}${collageIds.map((id, j) => framed(id, '(min-width: 900px) 18vw, 40vw', { eager: true, cls: `p${j + 1}`, r: j ? 6 : -7, caption: itemOfPhoto.get(id), fr })).join('')}${note ? `<p class="hand-note" aria-hidden="true">${esc(note)}</p>` : ''}${badge}</div>`
      : framed(hr.photo, '(min-width: 900px) 45vw, 100vw', { eager: 'high', cls: 'hero-frame', fr });
    hero = `<header id="top" class="hero hero-split hero-${hr.variant}${work ? ' work-first' : ''} fr-${fr}"><div class="wrap two hero-in"><div class="hero-text">${heroText}</div><div class="hero-img">${visual}</div></div></header>`;
  } else if (hr.variant === 'stack') {
    hero = `<header id="top" class="hero hero-stack"><div class="wrap hero-in">${heroText}</div><div class="bleed"><div class="hero-img tile">${img(hr.photo, '100vw', '', 'high')}</div></div></header>`;
  } else {
    hero = `<header id="top" class="hero hero-type"><div class="wrap hero-in"><span class="monogram" aria-hidden="true">${esc(f.name.replace(/^(the|le|la)\s+/i, '').charAt(0))}</span>${heroText}</div></header>`;
  }

  // ---------- one floating pill once the hero has scrolled away, and the order bar for food and shops
  const pillHref = chat ? actionHref(hr.primary === 'book' ? 'book' : 'whatsapp', hr) ?? wa() : tel;
  const pill = pillHref ? `<a class="float-wa" href="${esc(pillHref)}"${chat ? ' target="_blank" rel="noopener"' : ''} data-pill>${chat ? ICON.whatsapp : ICON.phone}<span>${esc(chat ? ACTION_LABEL[verb === 'Book' ? 'book' : 'whatsapp'] : 'Call us')}</span></a>` : '';
  const cartOn = sells && !!chat && (offerSec?.items.length ?? 0) >= 2;
  const obar = cartOn ? `<div class="obar" data-obar role="region" aria-label="Your order"><p><b data-ocount>0</b> <span data-olabel>items</span></p><button type="button" class="o-clear" data-oclear>Clear</button><a class="btn btn-primary" data-osend href="${esc(wa())}" target="_blank" rel="noopener" data-wa="${esc(waLink(chat, '', f.country) ?? '')}">${ICON.whatsapp}<span>Send order</span></a></div>` : '';

  // ---------- footer: the contact line, and for personal and creative brands the name set huge and faint
  const ig = f.instagram?.replace(/^@/, '');
  const contact = [
    chat && `<a href="${esc(wa())}" target="_blank" rel="noopener">${ICON.whatsapp}<span>WhatsApp</span></a>`,
    tel && `<a href="${esc(tel)}">${ICON.phone}<span>${esc(prettyPhone(callNo, f.country))}</span></a>`,
    f.address && (dir ? `<a href="${esc(dir)}" target="_blank" rel="noopener">${ICON.pin}<span>${esc(f.address)}</span></a>` : `<span>${ICON.pin}<span>${esc(f.address)}</span></span>`),
    ig && `<a href="https://instagram.com/${esc(ig)}" target="_blank" rel="noopener">${ICON.ig}<span>@${esc(ig)}</span></a>`,
    f.tiktok && `<a href="https://www.tiktok.com/@${esc(f.tiktok.replace(/^@/, ''))}" target="_blank" rel="noopener">${ICON.tiktok}<span>TikTok @${esc(f.tiktok.replace(/^@/, ''))}</span></a>`,
    f.facebook && `<a href="https://facebook.com/${esc(f.facebook)}" target="_blank" rel="noopener">${ICON.fb}<span>Facebook</span></a>`,
    ...linksIn(f.links, 'social').filter((l) => !(l.id === 'instagram' && f.instagram) && !(l.id === 'tiktok' && f.tiktok) && !(l.id === 'facebook' && f.facebook)).map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${l.id === 'instagram' ? ICON.ig : l.id === 'tiktok' ? ICON.tiktok : l.id === 'facebook' ? ICON.fb : ICON.out}<span>${esc(l.label)}</span></a>`),
    f.email && `<a href="mailto:${esc(f.email)}"><span>${esc(f.email)}</span></a>`,
  ].filter(Boolean);
  const ghost = ['creative', 'beauty', 'events', 'other', 'food'].includes(f.kind);
  const gw = (1 / Math.max(4, f.name.length * (caps ? 0.5 : 0.56))).toFixed(4);
  const footer = `<footer class="foot"><div class="wrap"><div class="foot-top"><p class="brand"><span>${wordmark}</span></p><p class="muted">${esc([f.category, where].filter(Boolean).join(' · ') || f.offer.slice(0, 90))}</p></div><nav class="foot-links" aria-label="Contact">${contact.join('')}</nav><p class="fine">© ${opts.year ?? new Date().getFullYear()} ${esc(f.name)} · <a href="https://hiresyncly.site" target="_blank" rel="noopener">Site by Syncly</a></p></div>${ghost ? `<p class="ghost" aria-hidden="true" style="--gw:${gw}">${esc(f.name)}</p>` : ''}</footer>`;

  // ---------- structured data (only known facts; no self-serving review markup)
  const ldType = { food: 'Restaurant', beauty: 'BeautySalon', health: 'MedicalBusiness', retail: 'Store', creative: 'ProfessionalService', events: 'ProfessionalService', professional: 'ProfessionalService', other: 'LocalBusiness' }[f.kind];
  const ld: Record<string, unknown> = { '@context': 'https://schema.org', '@type': ldType, name: f.name, description: plan.description, url: opts.url };
  if (callNo) ld.telephone = `+${e164(callNo, f.country)}`;
  if (f.address) ld.address = { '@type': 'PostalAddress', streetAddress: f.address, addressLocality: f.area ?? f.city, addressRegion: f.city, addressCountry: f.country };
  if (f.hours) ld.openingHoursSpecification = f.hours.map((x) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][x.day], opens: `${String(Math.floor(x.open / 60)).padStart(2, '0')}:${String(x.open % 60).padStart(2, '0')}`, closes: `${String(Math.floor(Math.min(x.close, 1439) / 60)).padStart(2, '0')}:${String(Math.min(x.close, 1439) % 60).padStart(2, '0')}` }));
  if (nt?.closed && nt.from) ld.specialOpeningHoursSpecification = [{ '@type': 'OpeningHoursSpecification', opens: '00:00', closes: '00:00', validFrom: nt.from, validThrough: nt.until ?? nt.from }];
  const same = [...new Set([f.instagram && `https://instagram.com/${f.instagram.replace(/^@/, '')}`, f.tiktok && `https://www.tiktok.com/@${f.tiktok.replace(/^@/, '')}`, f.facebook && `https://facebook.com/${f.facebook}`, f.website, ...(Object.entries(f.links ?? {}) as [LinkId, string][]).filter(([id]) => LINKS[id].group === 'social' || LINKS[id].group === 'order').map(([, u]) => u)].filter(Boolean))];
  if (same.length) ld.sameAs = same;
  if (f.logo) ld.logo = `${opts.url}/${f.logo}`;
  const heroPhoto = hr.photo ? ph.get(hr.photo) : undefined;
  if (heroPhoto) ld.image = `${opts.url}/${heroPhoto.file}`;

  const css = styles(t, pal, frame);
  const script = `document.documentElement.classList.add('js');
document.querySelectorAll('[data-copy]').forEach(function(b){b.addEventListener('click',function(){var v=b.getAttribute('data-copy');var done=function(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy'},1800)};if(navigator.clipboard){navigator.clipboard.writeText(v).then(done,function(){})}else{var t=document.createElement('textarea');t.value=v;document.body.appendChild(t);t.select();try{document.execCommand('copy');done()}catch(e){}t.remove()}})});
(function(){var H=${JSON.stringify(f.hours ?? null)},Z=${JSON.stringify(TZ[f.country] ?? 'Africa/Lagos')},D=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function now(){try{var p=new Intl.DateTimeFormat('en-GB',{timeZone:Z,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()),o={};p.forEach(function(x){o[x.type]=x.value});return{d:D.indexOf(o.weekday),m:+o.hour*60+ +o.minute}}catch(e){var d=new Date();return{d:d.getDay(),m:d.getHours()*60+d.getMinutes()}}}
function t(m){var h=Math.floor(m/60)%24,mm=m%60,a=h>=12?'pm':'am';return((h%12)||12)+(mm?':'+(mm<10?'0':'')+mm:'')+a}
function status(){if(!H)return null;var n=now(),today=H.filter(function(x){return x.day===n.d});for(var i=0;i<today.length;i++){if(n.m>=today[i].open&&n.m<today[i].close)return{open:true,text:'Open now',sub:'Closes '+t(today[i].close)}}
for(var k=0;k<8;k++){var d=(n.d+k)%7,list=H.filter(function(x){return x.day===d&&(k>0||x.open>n.m)}).sort(function(a,b){return a.open-b.open});if(list.length)return{open:false,text:'Closed now',sub:'Opens '+(k===0?'':k===1?'tomorrow ':D[d]+' ')+t(list[0].open)}}return null}
var N=${JSON.stringify(nt ? { from: nt.from ?? '', until: nt.until ?? '', closed: !!nt.closed } : null)};
function today(){try{return new Intl.DateTimeFormat('en-CA',{timeZone:Z,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}catch(e){return new Date().toISOString().slice(0,10)}}
var td=today(),nOn=!!N&&(!N.from||td>=N.from)&&(!N.until||td<=N.until);
document.querySelectorAll('[data-notice]').forEach(function(e){if(!nOn)e.remove()});
var s=status();if(nOn&&N.closed){var nx=N.until?new Date(N.until+'T12:00:00Z'):null;if(nx)nx.setUTCDate(nx.getUTCDate()+1);s={open:false,text:'Closed today',sub:nx?'Back '+D[nx.getUTCDay()]+' '+nx.getUTCDate()+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][nx.getUTCMonth()]:'See the notice above'}}
if(s){document.querySelectorAll('[data-open]').forEach(function(e){e.textContent=s.text});document.querySelectorAll('[data-next]').forEach(function(e){e.textContent=s.sub});document.querySelectorAll('[data-open-pill]').forEach(function(e){e.hidden=false;e.className='hero-open '+(s.open?'is-open':'is-closed');e.textContent=s.text+' · '+s.sub})}
var RM=matchMedia('(prefers-reduced-motion: reduce)').matches,HOV=matchMedia('(hover: hover)').matches;
if('IntersectionObserver'in window&&!RM){var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}})},{rootMargin:'0px 0px -6% 0px'});document.querySelectorAll('.rv,.tile').forEach(function(e){io.observe(e)})}else document.querySelectorAll('.rv,.tile').forEach(function(e){e.classList.add('in')});
document.querySelectorAll('a[href^="#"]').forEach(function(a){a.addEventListener('click',function(e){var id=a.getAttribute('href').slice(1),el=id&&document.getElementById(id);if(el){e.preventDefault();el.scrollIntoView({behavior:RM?'auto':'smooth'});history.replaceState(null,'','#'+id)}})});
var top=document.querySelector('[data-top]'),pill=document.querySelector('[data-pill]'),hero=document.getElementById('top'),bar=document.querySelector('.prog'),ticking=false;
function onScroll(){ticking=false;var y=scrollY;if(top)top.classList.toggle('scrolled',y>8);if(bar){var m=document.documentElement.scrollHeight-innerHeight;bar.style.transform='scaleX('+(m>0?Math.min(1,y/m):0)+')'}}
addEventListener('scroll',function(){if(!ticking){ticking=true;requestAnimationFrame(onScroll)}},{passive:true});onScroll();
if(pill&&hero&&'IntersectionObserver'in window){new IntersectionObserver(function(es){pill.classList.toggle('on',!es[0].isIntersecting)}).observe(hero)}
var reel=document.querySelector('[data-reel]');if(reel){var ps=[].slice.call(reel.querySelectorAll('[data-panel]')),cur=0,auto=null,stop=function(){if(auto){clearInterval(auto);auto=null}};
function open(i){cur=i;ps.forEach(function(p,j){p.classList.toggle('on',j===i)})}
ps.forEach(function(p,j){p.addEventListener('click',function(){stop();open(j)});p.addEventListener('focus',function(){stop();open(j)});p.addEventListener('mouseenter',function(){if(HOV){stop();open(j)}})});
if(!RM&&ps.length>1){auto=setInterval(function(){if(scrollY>240){stop();return}open((cur+1)%ps.length)},6500)}}
document.querySelectorAll('[data-strip]').forEach(function(st){var nav=st.nextElementSibling;if(!nav)return;nav.querySelectorAll('[data-dir]').forEach(function(b){b.addEventListener('click',function(){st.scrollBy({left:(+b.getAttribute('data-dir'))*st.clientWidth*.8,behavior:RM?'auto':'smooth'})})})});
var lbs=[].slice.call(document.querySelectorAll('[data-lb]'));if(lbs.length&&window.HTMLDialogElement){var dl=document.createElement('dialog');dl.className='lb';dl.innerHTML='<figure><img alt=""><figcaption><span class="lb-c"></span><span class="lb-n"></span></figcaption></figure><button type="button" class="x" aria-label="Close">×</button><button type="button" class="pv" aria-label="Previous">←</button><button type="button" class="nx" aria-label="Next">→</button>';document.body.appendChild(dl);
var set=[],at=0,im=dl.querySelector('img');function show(i){at=(i+set.length)%set.length;var a=set[at],src=a.querySelector('img');im.src=a.getAttribute('href');im.alt=src?src.alt:'';dl.querySelector('.lb-c').textContent=a.getAttribute('data-cap')||'';dl.querySelector('.lb-n').textContent=(at<9?'0':'')+(at+1)+' / '+(set.length<10?'0':'')+set.length}
lbs.forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();var g=a.getAttribute('data-lb');set=lbs.filter(function(x){return x.getAttribute('data-lb')===g});show(set.indexOf(a));dl.showModal()})});
dl.querySelector('.x').onclick=function(){dl.close()};dl.querySelector('.pv').onclick=function(){show(at-1)};dl.querySelector('.nx').onclick=function(){show(at+1)};dl.addEventListener('click',function(e){if(e.target===dl)dl.close()});
dl.addEventListener('keydown',function(e){if(e.key==='ArrowLeft')show(at-1);if(e.key==='ArrowRight')show(at+1)});var sx=0;dl.addEventListener('touchstart',function(e){sx=e.touches[0].clientX},{passive:true});dl.addEventListener('touchend',function(e){var dx=e.changedTouches[0].clientX-sx;if(Math.abs(dx)>40)show(at+(dx<0?1:-1))})}
var ob=document.querySelector('[data-obar]');if(ob){var L={},send=ob.querySelector('[data-osend]'),base=send.getAttribute('data-wa');
function sync(){var n=0,lines=[];Object.keys(L).forEach(function(k){n+=L[k].q;lines.push('- '+L[k].q+' x '+k+(L[k].p?' ('+L[k].p+')':''))});ob.querySelector('[data-ocount]').textContent=n;ob.querySelector('[data-olabel]').textContent=n===1?'item':'items';ob.classList.toggle('on',n>0);document.body.classList.toggle('ordering',n>0);send.href=base.replace(/text=.*$/,'')+(base.indexOf('?')<0?'?':'')+'text='+encodeURIComponent(${JSON.stringify(`Hello ${f.name}, I'd like to order:`)}+'\\n'+lines.join('\\n'));document.querySelectorAll('[data-add]').forEach(function(a){var k=a.getAttribute('data-add');a.classList.toggle('picked',!!L[k]);a.querySelector('span:last-child').textContent=L[k]?'Added '+L[k].q:'Add'})}
document.querySelectorAll('[data-add]').forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();var k=a.getAttribute('data-add');L[k]=L[k]||{q:0,p:a.getAttribute('data-price')};L[k].q++;sync()})});ob.querySelector('[data-oclear]').addEventListener('click',function(){L={};sync()})}
if(HOV&&!RM){var pk=null;document.querySelectorAll('[data-peek]').forEach(function(r){r.addEventListener('mouseenter',function(){if(!pk){pk=document.createElement('div');pk.className='peek';pk.innerHTML='<img alt="">';document.body.appendChild(pk)}pk.firstChild.src=r.getAttribute('data-peek');pk.classList.add('on')});r.addEventListener('mousemove',function(e){if(pk)pk.style.transform='translate('+(e.clientX+28)+'px,'+(e.clientY-120)+'px)'});r.addEventListener('mouseleave',function(){if(pk)pk.classList.remove('on')})})}
})();`;

  const favicon = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${pal.brand}"/><text x="32" y="44" font-family="Georgia,serif" font-size="36" font-weight="700" text-anchor="middle" fill="${pal.onBrand}">${esc(f.name.replace(/^(the|le|la)\s+/i, '').charAt(0).toUpperCase())}</text></svg>`)}`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(plan.title)}</title>
<meta name="description" content="${esc(plan.description)}">
<link rel="canonical" href="${esc(opts.url)}">
<meta name="theme-color" content="${pal.bg}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(plan.title)}"><meta property="og:description" content="${esc(plan.description)}"><meta property="og:url" content="${esc(opts.url)}">${opts.share || heroPhoto ? `<meta property="og:image" content="${esc(`${opts.url}/${opts.share ?? heroPhoto!.file}`)}">` : ''}<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${favicon}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${t.fonts}&display=swap">
${heroPhoto ? `<link rel="preload" as="image" href="${esc(heroPhoto.file)}">` : ''}
<style>${css}</style>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body class="t-${t.id} k-${f.kind} fr-${frame}">
<div class="prog" aria-hidden="true"></div>
${notice}
${nav}
${hero}
<main>
${(() => { const out = sections.map(section); const ci = sections.findIndex((x) => x.kind === 'cta'); const extra = `${!hasOffer && getBand ? `<section class="sect get-sect"><div class="wrap">${getBand}</div></section>` : ''}${bank}`; if (ci < 0) out.push(extra); else out.splice(ci, 0, extra); return out.join('\n'); })()}
</main>
${footer}
${pill}
${obar}
<script>${script}</script>
</body>
</html>`;

  const llms = `# ${f.name}\n\n> ${f.offer}\n\n${nt && (!nt.until || nt.until >= new Date().toISOString().slice(0, 10)) ? `Notice${nt.from || nt.until ? ` (${[nt.from, nt.until].filter(Boolean).join(' to ')})` : ''}: ${nt.text}${nt.closed ? ' (closed on these dates)' : ''}\n\n` : ''}${[...gets.map((l) => `- ${l.cta}: ${l.url}`), f.bank && `- Pay by transfer: ${f.bank.bank}, ${f.bank.accountName}, ${f.bank.accountNumber}`, f.address && `- Address: ${f.address}`, callNo && `- Phone/WhatsApp: +${e164(callNo, f.country)}`, f.hoursText && `- Hours: ${f.hoursText}`, f.rating && `- Google rating: ${f.rating} (${f.ratingCount} reviews)`, f.instagram && `- Instagram: https://instagram.com/${f.instagram.replace(/^@/, '')}`].filter(Boolean).join('\n')}\n\n## ${f.kind === 'food' ? 'Menu' : 'Offer'}\n\n${f.items.map((i) => `- ${i.name}${i.price ? `: ${showPrice(i.price, f.country)}` : ''}`).join('\n')}\n`;
  return { html, llms, robots: 'User-agent: *\nAllow: /\n' };
}

// ---------------------------------------------------------------- the design system

function styles(t: Theme, p: Palette, frame: string) {
  const caps = !!t.display.caps;
  const dark = t.mode === 'dark';
  const d = t.display;
  const stretch = d.stretch ? `font-stretch:${d.stretch};` : '';
  const up = caps ? 'text-transform:uppercase;' : '';
  const square = t.btn === 'square';
  const lab = t.label === 'mono' ? 'font-family:var(--mono);font-size:.74rem;font-weight:500;letter-spacing:.1em;text-transform:uppercase;' : 'font-family:var(--body);font-size:.75rem;font-weight:600;letter-spacing:.16em;text-transform:uppercase;';
  return `
:root{--bg:${p.bg};--surface:${p.surface};--ink:${p.ink};--muted:${p.muted};--line:${p.line};--brand:${p.brand};--on-brand:${p.onBrand};--brand-ink:${p.brandInk};--acc-l:${p.accentOnLight};--acc-d:${p.accentOnDark};--deep:${p.deep};--on-deep:${p.onDeep};--tint:${p.tint};--paper:${p.paper};--on-paper:${p.onPaper};--card:${dark ? p.surface : '#fff'};
--display:${d.family};--body:${t.body.family};--mono:${t.mono ?? 'ui-monospace, SFMono-Regular, Menlo, monospace'};--hand:${t.hand ?? d.family};
--r-btn:${t.radius.btn};--r-card:${t.radius.card};--r-img:${t.radius.img};--ease:cubic-bezier(.2,.7,.2,1);--toph:68px;
--s-1:clamp(.84rem,.8rem + .15vw,.92rem);--s0:clamp(1rem,.96rem + .22vw,1.12rem);--s1:clamp(1.15rem,1.06rem + .45vw,1.4rem);--s2:clamp(1.45rem,1.2rem + 1vw,2.1rem);--s3:clamp(1.9rem,1.3rem + 2.4vw,3.4rem);
--s4:${caps ? 'clamp(2.6rem,1.2rem + 5.6vw,7rem)' : 'clamp(2.5rem,1.3rem + 4.4vw,6rem)'};--s5:${caps ? 'clamp(3.4rem,1rem + 9vw,10.2rem)' : 'clamp(3.1rem,1rem + 7.6vw,8.6rem)'};--s6:${caps ? 'clamp(3.2rem,1.4rem + 6.4vw,7.8rem)' : 'clamp(3rem,1.3rem + 5.6vw,7.2rem)'};
--gut:clamp(16px,4vw,56px);--sect:clamp(76px,10vw,144px)}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-padding-top:84px}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--body);font-weight:${t.body.weight};${t.body.stretch ? `font-stretch:${t.body.stretch};` : ''}font-size:var(--s0);line-height:1.6;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;overflow-x:hidden}
img{display:block;max-width:100%;height:auto}
a{color:inherit}
:focus-visible{outline:3px solid var(--brand-ink);outline-offset:3px}
::selection{background:var(--brand);color:var(--on-brand)}
h1,h2,h3{font-family:var(--display);font-weight:${d.weight};letter-spacing:${d.tracking};line-height:${d.leading};margin:0;text-wrap:balance;${up}${stretch}}
h2{font-size:var(--s4)}h3{font-size:var(--s1);line-height:1.1}
h1 em,h2 em{font-style:${d.accentItalic ? 'italic' : 'normal'};color:var(--brand-ink)}
p{margin:0;text-wrap:pretty}
.wrap{width:100%;max-width:1320px;margin-inline:auto;padding-inline:var(--gut)}
.narrow{max-width:860px}
.bleed{padding-inline:var(--gut)}
.two{display:grid;gap:clamp(28px,5vw,80px);align-items:center}
@media(min-width:900px){.two{grid-template-columns:1.05fr .95fr}}
.label{${lab}color:var(--brand-ink);margin-bottom:1rem}
.muted{color:var(--muted)}
.lede{font-size:var(--s1);color:var(--muted);max-width:36ch;line-height:1.45}
.sect{padding-block:var(--sect)}
.sect-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:18px 48px;margin-bottom:clamp(32px,5vw,64px)}
.sect-head h2{max-width:${caps ? '15ch' : '16ch'}}
.sh-side{max-width:38ch;color:var(--muted);padding-bottom:.4em}
${t.rule ? '.sect:not([class*="tone-"])+.sect:not([class*="tone-"]){border-top:1px solid var(--line)}' : ''}
/* tones: the same parts, painted on the dark block, the accent block or light paper */
.tone-deep{--bg:var(--deep);--surface:color-mix(in srgb,var(--on-deep) 8%,var(--deep));--card:color-mix(in srgb,var(--on-deep) 7%,var(--deep));--ink:var(--on-deep);--muted:color-mix(in srgb,var(--on-deep) 68%,var(--deep));--line:color-mix(in srgb,var(--on-deep) 18%,var(--deep));--brand-ink:var(--acc-d);background:var(--bg);color:var(--ink)}
.tone-accent{--bg:var(--brand);--surface:color-mix(in srgb,var(--on-brand) 10%,var(--brand));--card:color-mix(in srgb,var(--on-brand) 9%,var(--brand));--ink:var(--on-brand);--muted:color-mix(in srgb,var(--on-brand) 82%,var(--brand));--line:color-mix(in srgb,var(--on-brand) 26%,var(--brand));--brand-ink:var(--on-brand);background:var(--bg);color:var(--ink)}
.tone-accent .btn-primary{background:var(--on-brand);color:var(--brand)}
.tone-tint{background:var(--tint)}
.tone-paper{--bg:var(--paper);--surface:color-mix(in srgb,var(--on-paper) 6%,var(--paper));--card:#fff;--ink:var(--on-paper);--muted:color-mix(in srgb,var(--on-paper) 68%,var(--paper));--line:color-mix(in srgb,var(--on-paper) 16%,var(--paper));--brand-ink:var(--acc-l);background:var(--bg);color:var(--ink)}
/* buttons: one solid accent button and a text link */
.btns{display:flex;flex-wrap:wrap;align-items:center;gap:12px 24px}
.btn{position:relative;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;gap:.6em;min-height:54px;padding:0 1.6em;border-radius:var(--r-btn);border:0;font:${caps ? '700 .92rem' : '600 1rem'}/1 var(--body);${caps ? 'text-transform:uppercase;letter-spacing:.07em;' : ''}text-decoration:none;cursor:pointer;transition:transform .2s var(--ease),box-shadow .2s,background .25s,color .25s,border-color .25s;-webkit-tap-highlight-color:transparent}
.btn svg{width:1.25em;height:1.25em;flex:none}
.btn .arr{transition:transform .25s var(--ease)}.btn:hover .arr{transform:translateX(4px)}
.btn-primary{background:var(--brand);color:var(--on-brand)}
${square ? `.btn-primary::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.3) 50%,transparent 70%);transform:translateX(-120%);pointer-events:none}
@media(hover:hover){.btn-primary:hover{transform:translate(-2px,-2px);box-shadow:4px 4px 0 var(--ink)}.btn-primary:hover::after{transform:translateX(120%);transition:transform .7s}}
.btn:active{transform:translate(1px,1px);box-shadow:none}` : `.btn-primary:hover{background:color-mix(in srgb,var(--brand) 86%,${dark ? '#fff' : '#000'})}.btn:active{transform:scale(.97)}`}
.btn-ghost{border:1.5px solid color-mix(in srgb,var(--ink) 26%,transparent);color:var(--ink);background:transparent}.btn-ghost:hover{border-color:var(--ink)}
.btn-small{min-height:42px;padding:0 1.05em;font-size:${caps ? '.8rem' : '.9rem'}}
.tlink{display:inline-flex;align-items:center;gap:.45em;min-height:44px;color:inherit;font-weight:600;text-decoration:underline;text-decoration-thickness:1.5px;text-underline-offset:6px;${caps ? 'text-transform:uppercase;letter-spacing:.06em;font-size:.88rem;' : ''}}
.tlink:hover{color:var(--brand-ink)}.tlink svg{width:18px;height:18px}
.get{margin-top:clamp(28px,4vw,44px);padding-top:clamp(22px,3vw,30px);border-top:1px solid var(--line);display:grid;gap:.4rem}.get .label{margin:0}
.get-row{display:flex;flex-wrap:wrap;gap:.6rem}
.btn-plat{background:var(--card);color:var(--ink);border:1px solid var(--line);min-height:48px}.btn-plat:hover{border-color:var(--brand-ink);color:var(--brand-ink)}
.get-sect{padding-block:calc(var(--sect)*.55)}.get-sect .get{margin-top:0;border-top:0;padding-top:0}
.pay{padding-block:calc(var(--sect)*.7)}
.bankcard{background:var(--surface);border:1px solid var(--line);border-radius:var(--r-card);padding:clamp(22px,4vw,36px);display:grid;gap:.7rem;max-width:560px;margin-inline:auto;text-align:center}
.bankcard .label{display:inline-flex;align-items:center;justify-content:center;gap:.5em;margin:0}.bankcard .label svg{width:1.2em;height:1.2em}
.acct{display:flex;align-items:center;justify-content:center;gap:.8rem;flex-wrap:wrap;margin:0}
.acct-no{font-family:var(--mono);font-size:var(--s3);letter-spacing:.04em;font-weight:600;color:var(--ink);font-variant-numeric:tabular-nums}
.copy{font:600 .9rem/1 var(--body);padding:.7em 1.1em;border-radius:999px;border:1px solid var(--line);background:var(--bg);color:var(--ink);cursor:pointer}.copy:hover{border-color:var(--brand-ink)}
.acct-meta{margin:0;display:grid;gap:.15rem}.acct-meta b{font-size:var(--s1)}.acct-meta span{color:var(--muted)}
.small{font-size:var(--s-1)}.review-cta{margin-top:clamp(20px,3vw,32px)}
.stars{display:inline-flex;gap:2px;color:#E0A100;vertical-align:-2px}.stars i{display:inline-flex;width:16px;height:16px;opacity:.28}.stars i.on{opacity:1}.stars svg{width:100%;height:100%}
.price{font-variant-numeric:tabular-nums lining-nums;font-weight:650;color:var(--brand-ink);white-space:nowrap;font-size:1.05rem}
.prog{position:fixed;left:0;top:0;height:4px;width:100%;z-index:60;background:var(--brand);transform:scaleX(0);transform-origin:left;pointer-events:none}
/* notice + header */
.notice{position:relative;z-index:31;background:var(--deep);color:var(--on-deep);font-size:var(--s-1);line-height:1.4}
.notice .wrap{display:flex;align-items:center;gap:.7em;padding-block:.7em;flex-wrap:wrap}
.notice p{margin:0;flex:1 1 14em;font-weight:500}
.notice a{color:inherit;font-weight:650;text-decoration:underline;text-underline-offset:3px;white-space:nowrap}
.n-dot{width:8px;height:8px;border-radius:50%;background:#F5B83D;box-shadow:0 0 0 4px rgba(245,184,61,.28);flex:none}
.n-closed .n-dot{background:#E5533D;box-shadow:0 0 0 4px rgba(229,83,61,.3)}
.top{position:sticky;top:0;z-index:30;height:var(--toph);display:flex;align-items:center;background:color-mix(in srgb,var(--bg) 86%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);border-bottom:1px solid transparent;transition:border-color .3s,background .3s,color .3s}
.top.scrolled{border-bottom-color:var(--line)}
.top.on-photo{margin-bottom:calc(-1 * var(--toph))}
.top.on-photo:not(.scrolled){background:transparent;-webkit-backdrop-filter:none;backdrop-filter:none;color:#fff}
.top.on-photo:not(.scrolled) .acc{color:var(--acc-d)}
.top-in{display:flex;align-items:center;justify-content:space-between;gap:14px}
.brand{display:inline-flex;align-items:center;gap:10px;min-width:0;font-family:var(--display);font-weight:${Math.min(800, d.weight + (caps ? 0 : 60))};font-size:${caps ? '1.55rem' : '1.4rem'};line-height:1;letter-spacing:${caps ? '.01em' : d.tracking};text-decoration:none;${up}${stretch}}
.brand>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.brand .acc{color:var(--brand-ink)}
.brand-logo{width:38px;height:38px;border-radius:50%;object-fit:cover;background:#fff;flex:none}
.top-links{display:flex;align-items:center;gap:24px;font-size:.92rem;flex:none}
.top-links>a:not(.btn){text-decoration:none;opacity:.78;display:none;${caps || t.label === 'mono' ? 'text-transform:uppercase;letter-spacing:.1em;font-size:.8rem;font-weight:600;' : ''}}
.top-links>a:not(.btn):hover{opacity:1}
.top .wide{display:none}
@media(min-width:760px){.top-links>a:not(.btn){display:inline}}
@media(min-width:1000px){.top .wide{display:inline}}
@media(max-width:420px){.brand{font-size:${caps ? '1.3rem' : '1.2rem'}}.brand-logo{width:32px;height:32px}.brand>span{white-space:normal;line-height:1.02;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}.brand>span.long{font-size:.88em}}
/* hero */
.hero{position:relative}
.hero-h{font-size:var(--s6)}
.hero-h .w{display:inline-block;padding-bottom:.14em;margin-bottom:-.14em;clip-path:inset(-1em -.5em 0 -.5em)}
.hero-h .w>i{display:inline-block;font-style:inherit}
.hero-eyebrow{display:flex;align-items:center}
.hero-eyebrow .dot{width:8px;height:8px;border-radius:50%;background:var(--brand);margin-right:10px;flex:none;box-shadow:0 0 0 4px color-mix(in srgb,var(--brand) 20%,transparent)}
.hero-sub{font-size:var(--s1);line-height:1.45;max-width:36ch;margin-top:1.3rem;color:color-mix(in srgb,currentColor 82%,transparent)}
.hero-btns{margin-top:2rem}
.hero-open{margin-top:1.3rem;display:inline-flex;align-items:center;gap:.5em;font-size:.9rem;font-weight:500}
.hero-open::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
.hero-open.is-open::before{background:#2BB24C;box-shadow:0 0 0 4px color-mix(in srgb,#2BB24C 25%,transparent)}
.hero-open.is-closed::before{background:#C2412D}
.hero-facts{list-style:none;margin:2.2rem 0 0;padding:18px 0 0;border-top:1px solid var(--line);display:flex;flex-wrap:wrap;gap:16px 40px}
.hero-facts b{display:block;font-family:var(--display);font-weight:${d.weight};font-size:clamp(1.8rem,1.4rem + 1vw,2.4rem);line-height:1;${up}${stretch}}
.hero-facts span{display:block;margin-top:6px;font-size:.82rem;color:var(--muted)}
.hero-photo{min-height:min(96svh,920px);display:grid;align-items:end;color:#fff;isolation:isolate;overflow:hidden;background:var(--deep)}
.hero-photo .hero-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2}
.hero-photo .scrim{position:absolute;inset:0;z-index:-1;background:linear-gradient(180deg,rgba(0,0,0,.5) 0%,rgba(0,0,0,.08) 24%,rgba(0,0,0,.3) 46%,rgba(0,0,0,.84) 100%)}@media(min-width:900px){.hero-photo .scrim{background:linear-gradient(90deg,rgba(0,0,0,.72) 0%,rgba(0,0,0,.35) 48%,rgba(0,0,0,.05) 75%),linear-gradient(180deg,rgba(0,0,0,.45) 0%,rgba(0,0,0,0) 22%)}}
.hero-photo .hero-in{padding-block:calc(var(--toph) + 80px) clamp(40px,7vw,88px)}
.hero-photo .label{color:#fff}.hero-photo .hero-h em{color:var(--acc-d)}
.hero-split .hero-in{padding-block:clamp(24px,4vw,64px) clamp(56px,8vw,112px)}
.hero-split .hero-img{width:100%}
.hero-frame img{width:100%;aspect-ratio:4/5;object-fit:cover}
@media(min-width:900px){.hero-frame img{max-height:78svh}}
@media(max-width:899px){.work-first .hero-img{order:-1}.work-first .hero-in{padding-top:12px}}
.hero-stack .hero-in{padding-block:clamp(24px,5vw,64px) clamp(28px,4vw,48px)}
.hero-stack .hero-h{max-width:16ch}
.hero-stack .hero-img{overflow:hidden;border-radius:var(--r-img)}.hero-stack .hero-img img{aspect-ratio:4/5;object-fit:cover;width:100%}
@media(min-width:760px){.hero-stack .hero-img img{aspect-ratio:21/9}}
.hero-type{background:var(--deep);color:var(--on-deep);overflow:hidden;--line:color-mix(in srgb,var(--on-deep) 18%,var(--deep));--muted:color-mix(in srgb,var(--on-deep) 68%,var(--deep))}
.hero-type .hero-in{position:relative;padding-block:clamp(64px,11vw,160px)}
.hero-type .label,.hero-type .hero-h em{color:var(--acc-d)}
.hero-type .tlink{color:var(--on-deep)}
.monogram{position:absolute;right:-.05em;bottom:-.3em;font-family:var(--display);font-size:clamp(14rem,40vw,34rem);line-height:1;color:var(--brand);opacity:.2;pointer-events:none;z-index:0;${up}}
.hero-type .hero-in>*:not(.monogram){position:relative;z-index:1}
/* the reel hero: their work in tall panels, one open */
.hero-reel{padding-top:clamp(6px,1vw,14px)}
.reel{display:flex;flex-direction:column;gap:6px}
.panel{position:relative;margin:0;overflow:hidden;border-radius:min(var(--r-card),14px);background:var(--deep);color:#fff;height:56px;flex:none;cursor:pointer;transition:height .7s var(--ease),flex .7s var(--ease)}
.panel.on{height:min(54svh,500px);cursor:default}
.panel img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 22%!important;filter:brightness(.66) saturate(.8);transition:filter .7s}
.panel.on img{filter:none}
.panel::after{content:"";position:absolute;inset:0;background:linear-gradient(to top,rgba(12,8,5,.8),rgba(12,8,5,0) 55%);pointer-events:none}
.spine{position:absolute;inset:0;z-index:2;display:flex;align-items:center;justify-content:space-between;padding:0 18px;transition:opacity .3s}
.spine b{font-family:var(--display);font-weight:${d.weight};font-size:22px;line-height:1;${up}${stretch}}
.spine .pl{font-size:22px;color:var(--acc-d)}
.panel.on .spine{opacity:0;pointer-events:none}
.panel-cap{position:absolute;left:0;right:0;bottom:0;z-index:2;padding:clamp(16px,2.6vw,34px);display:grid;gap:6px;transition:opacity .5s .2s,transform .5s .2s}
.panel:not(.on) .panel-cap{opacity:0;transform:translateY(12px)}
.panel-cap .label{color:color-mix(in srgb,var(--acc-d) 70%,#fff);margin:0}
.panel-nm{font-family:var(--display);font-weight:${d.weight};font-size:clamp(40px,6.4vw,112px);line-height:.9;letter-spacing:${d.tracking};${up}${stretch}}
@media(max-width:899px){.reel .panel:nth-child(n+4){display:none}}
@media(min-width:900px){.reel{flex-direction:row;height:calc(100svh - var(--toph) - 250px);min-height:440px;max-height:760px}.panel,.panel.on{height:auto}.panel{flex:1}.panel.on{flex:5.2}.spine{align-items:flex-end;justify-content:center;padding:0 0 22px}.spine b{writing-mode:vertical-rl;transform:rotate(180deg);white-space:nowrap}.spine .pl{display:none}}
.reel-text{display:grid;gap:18px 56px;padding-block:clamp(22px,3vw,40px) clamp(36px,5vw,64px);align-items:end}
.reel-text .hero-h{font-size:${caps ? 'clamp(3.2rem,1rem + 6.6vw,8.4rem)' : 'clamp(2.9rem,1rem + 5.6vw,7.4rem)'};max-width:${caps ? '12ch' : '13ch'}}
.reel-side .hero-sub{margin-top:0}.reel-side .hero-btns{margin-top:1.4rem}
@media(min-width:900px){.reel-text{grid-template-columns:1.8fr 1fr}}
.hero-reel .hero-facts{margin-top:0}
/* frames */
.pol{margin:0;position:relative;background:#F6EFE4;padding:10px 10px 48px;box-shadow:0 26px 54px rgba(0,0,0,${dark ? '.55' : '.22'});transform:rotate(var(--r,2.5deg))}
.pol::before{content:"";position:absolute;left:50%;top:-13px;width:42%;max-width:96px;height:26px;margin-left:-21%;background:color-mix(in srgb,var(--brand) 78%,transparent);transform:rotate(-3deg);z-index:1}
.pol img{width:100%;aspect-ratio:4/5;object-fit:cover;background:#ddd}
.pol figcaption{position:absolute;left:8px;right:8px;bottom:9px;text-align:center;font:700 clamp(20px,2.2vw,28px)/1 var(--hand);color:#1c1410;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-transform:none;letter-spacing:0}
.collage{position:relative;width:100%;max-width:600px;margin-inline:auto;aspect-ratio:1/1.06}
.collage .pol{position:absolute}
.collage .p0{left:19%;top:4%;width:60%;z-index:2}.collage .p1{left:0;bottom:1%;width:41%;z-index:3}.collage .p2{right:0;top:15%;width:36%;z-index:3}
.collage.solo{aspect-ratio:auto;padding:22px 0}.collage.solo .p0{position:relative;left:auto;top:auto;width:min(82%,460px);margin-inline:auto}
.hand-note{position:absolute;left:-1%;top:-3%;z-index:4;margin:0;font:700 clamp(28px,3vw,40px)/.95 var(--hand);color:var(--brand-ink);transform:rotate(-8deg)}
.badge{position:absolute;right:-1%;bottom:-2%;z-index:5;width:clamp(100px,11vw,150px);aspect-ratio:1;display:grid;place-items:center;text-decoration:none}
.badge-disc{position:absolute;inset:0;border-radius:50%;background:var(--deep)}
.badge svg{position:absolute;inset:0;width:100%;height:100%}
.badge text{font:700 14.5px var(--body);letter-spacing:.08em;fill:var(--on-deep)}
.badge .core{position:relative;width:44%;aspect-ratio:1;border-radius:50%;background:var(--brand);color:var(--on-brand);display:grid;place-items:center;font-size:clamp(20px,2vw,28px);font-weight:700;transition:transform .25s var(--ease)}
.badge:hover .core{transform:scale(1.12) rotate(-12deg)}
.arch{margin:0;position:relative;padding:12px;max-width:560px;margin-inline:auto}
.arch::before{content:"";position:absolute;inset:0;border:1.5px solid color-mix(in srgb,var(--brand-ink) 55%,transparent);border-radius:999px 999px 38px 38px;pointer-events:none}
.arch img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:999px 999px 26px 26px}
.vf{margin:0;position:relative;overflow:hidden;border-radius:var(--r-img);color:#fff;background:#111}
.vf img{width:100%;aspect-ratio:4/5;object-fit:cover}
.vf i{position:absolute;width:22px;height:22px;border:2px solid rgba(255,255,255,.92);z-index:1}
.vf .c1{left:12px;top:12px;border-right:0;border-bottom:0}.vf .c2{right:12px;top:12px;border-left:0;border-bottom:0}.vf .c3{left:12px;bottom:12px;border-right:0;border-top:0}.vf .c4{right:12px;bottom:12px;border-left:0;border-top:0}
.vf .tc{position:absolute;left:44px;right:44px;display:flex;justify-content:space-between;gap:10px;font:500 11px/1 var(--mono);letter-spacing:.06em;text-transform:uppercase;text-shadow:0 1px 6px rgba(0,0,0,.6);z-index:1;white-space:nowrap}
.vf .tc-t{top:17px}.vf .tc-b{bottom:17px}
.vf .rec{display:inline-block;width:8px;height:8px;border-radius:50%;background:#E5372A;margin-right:7px;vertical-align:0}
.plain{margin:0;overflow:hidden;border-radius:var(--r-img)}.plain img{width:100%;aspect-ratio:4/5;object-fit:cover}
@media(prefers-reduced-motion:no-preference){.hero-h .w>i{animation:wordup .95s var(--ease) backwards;animation-delay:calc(var(--i) * 55ms + .1s)}
.hero-text>:not(.hero-h),.reel-side>*,.hero-in>.hero-sub,.hero-in>.hero-btns{animation:rise .95s var(--ease) backwards .45s}
.collage .pol{animation:pop 1.1s var(--ease) backwards}.collage .p0{animation-delay:.2s}.collage .p1{animation-delay:.45s}.collage .p2{animation-delay:.65s}
.badge svg{animation:spin 16s linear infinite}.hero-frame img,.hero-img .arch img,.hero-img .vf img{animation:settle 1.6s var(--ease) backwards}}
@keyframes wordup{from{transform:translateY(110%)}}@keyframes rise{from{transform:translateY(36px)}}@keyframes pop{from{translate:0 80px;scale:.9}}@keyframes spin{to{transform:rotate(360deg)}}@keyframes settle{from{transform:scale(1.1)}}
/* ticker */
.ticker{background:var(--brand);color:var(--on-brand);overflow:hidden;${caps ? 'border-block:3px solid var(--deep);' : ''}}
.ticker .track{display:flex;width:max-content;animation:slide 44s linear infinite}
.ticker ul{display:flex;list-style:none;margin:0;padding:0;flex:none}
.ticker li{font-family:var(--display);font-weight:${d.weight};font-size:clamp(22px,2.6vw,34px);line-height:1;padding:17px 0 15px 44px;white-space:nowrap;${up}${stretch}letter-spacing:${caps ? '.02em' : d.tracking}}
.ticker li::after{content:"${caps ? '/' : '✦'}";margin-left:44px;${caps ? '' : 'font-size:.55em;vertical-align:.25em;'}opacity:.7}
.ticker:hover .track{animation-play-state:paused}
@keyframes slide{to{transform:translateX(-50%)}}
/* strip */
.strip{border-bottom:1px solid var(--line)}
.strip ul{list-style:none;margin:0 auto;display:grid;grid-template-columns:1fr 1fr;gap:0}
@media(min-width:900px){.strip ul{grid-template-columns:repeat(4,1fr)}}
.strip li{display:flex;gap:12px;align-items:flex-start;padding:20px 14px 20px 0}
@media(min-width:900px){.strip li{padding:26px 24px}.strip li+li{border-left:1px solid var(--line)}.strip li:first-child{padding-left:0}}
.strip svg{width:22px;height:22px;flex:none;color:var(--brand-ink);margin-top:2px}
.strip b{display:block;font-weight:600;line-height:1.3}.strip small{display:block;color:var(--muted);font-size:var(--s-1);line-height:1.4;margin-top:2px}
/* offer: big numbered index rows */
.rows{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
.row{position:relative;display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:4px 14px;align-items:start;padding:20px 0;border-bottom:1px solid var(--line)}
.row .n{font-family:${t.label === 'mono' ? 'var(--mono)' : 'var(--display)'};font-size:${t.label === 'mono' ? '.82rem' : caps ? '1.3rem' : '1.25rem'};color:var(--brand-ink);padding-top:.45em;${caps ? '' : 'font-weight:600;'}}
.row .nm{font-size:${caps ? 'clamp(30px,5vw,80px)' : 'clamp(26px,3.6vw,54px)'};line-height:.95;transition:transform .4s var(--ease),color .3s;overflow-wrap:anywhere}
.rows-long .nm{font-size:${caps ? 'clamp(26px,3.8vw,60px)' : 'clamp(24px,3vw,44px)'}}
.row .ds{color:var(--muted);margin-top:10px;max-width:52ch;font-size:var(--s-1);line-height:1.5}
.row-end{grid-column:2;display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;margin-top:12px}
.thumb{grid-column:3;grid-row:1/span 2;width:84px}.thumb img{width:84px;aspect-ratio:4/5;object-fit:cover;border-radius:min(var(--r-img),8px)}
@media(min-width:760px){.row{grid-template-columns:64px minmax(0,1fr) auto;gap:6px 32px;padding:26px 0;align-items:center}.row .n{align-self:start}.row-end{grid-column:3;grid-row:1;margin:0;justify-content:flex-end}.thumb{display:none}}
@media(hover:hover){.row:hover .nm{transform:translateX(16px);color:var(--brand-ink)}}
.row-cat{font-size:var(--s2);margin:clamp(36px,5vw,56px) 0 14px}.row-cat:first-child{margin-top:0}
.ask{display:inline-flex;align-items:center;gap:8px;min-height:42px;padding:0 16px;border-radius:var(--r-btn);border:1.5px solid color-mix(in srgb,var(--ink) 30%,transparent);color:var(--ink);font-weight:600;font-size:.88rem;text-decoration:none;white-space:nowrap;${caps ? 'text-transform:uppercase;letter-spacing:.06em;font-size:.8rem;' : ''}transition:background .2s,color .2s,border-color .2s}
.ask:hover{background:var(--brand);border-color:var(--brand);color:var(--on-brand)}
.add{display:inline-flex;align-items:center;gap:8px;min-height:42px;padding:0 16px;border:2px solid var(--brand-ink);border-radius:${square ? '2px' : 'var(--r-btn)'};color:var(--ink);font:700 .8rem/1 var(--body);letter-spacing:.08em;text-transform:uppercase;text-decoration:none;white-space:nowrap;transition:background .15s,color .15s}
.add .plus-i{font-size:1.25em;line-height:0;color:var(--brand-ink)}
.add:hover,.add.picked{background:var(--brand);border-color:var(--brand);color:var(--on-brand)}.add:hover .plus-i,.add.picked .plus-i{color:inherit}
.peek{position:fixed;left:0;top:0;z-index:45;width:min(260px,22vw);padding:8px;background:#fff;box-shadow:0 24px 50px rgba(0,0,0,.35);pointer-events:none;opacity:0;transition:opacity .2s;border-radius:4px}
.peek.on{opacity:1}.peek img{width:100%;aspect-ratio:4/5;object-fit:cover}
.offer-cta{margin-top:clamp(32px,5vw,56px)}
.cards{display:grid;gap:clamp(16px,2.4vw,28px);grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))}
.card{background:var(--card);border-radius:var(--r-card);overflow:hidden;display:flex;flex-direction:column;${t.rule ? 'border:1px solid var(--line);' : ''}}
.card-img{overflow:hidden}.card-img img{width:100%;aspect-ratio:4/5;object-fit:cover}
.card-body{padding:22px;display:grid;gap:8px;align-content:start;flex:1}
.card-body h3{font-size:var(--s2)}
.card-body p{color:var(--muted);font-size:var(--s-1)}
.card-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-top:8px}
.cards.cols-4{grid-template-columns:repeat(2,minmax(0,1fr))}@media(min-width:900px){.cards.cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}.cards.cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}.cards.cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:520px){.cards.cols-4 .card-body{padding:14px}.cards.cols-4 .card-body h3{font-size:var(--s1)}}
.features{display:grid;gap:clamp(48px,8vw,104px)}
.feature{display:grid;gap:clamp(20px,4vw,64px);align-items:center}
@media(min-width:900px){.feature{grid-template-columns:1fr 1fr}.feature.flip .feature-img{order:2}}
.feature-img{overflow:hidden;border-radius:var(--r-img)}.feature-img img{width:100%;aspect-ratio:4/5;object-fit:cover;max-height:82svh}
.feature-text{display:grid;gap:16px;max-width:46ch}
.feature-text h3{font-size:var(--s3);line-height:.98}
.feature-text p{color:var(--muted);font-size:var(--s1);line-height:1.5}
.feature-end{display:flex;flex-wrap:wrap;align-items:center;gap:12px 18px}
.rows-more{margin-top:clamp(8px,2vw,24px)}
.num{font-family:${t.label === 'mono' ? 'var(--mono)' : 'var(--display)'};color:var(--brand-ink);font-size:1.05rem;font-weight:600;letter-spacing:.04em}
/* gallery: prints at their true shape, a 4:5 grid, a lightbox */
.tile{position:relative;display:block;overflow:hidden;border-radius:var(--r-img);background:var(--surface)}
.tile img{transition:transform 1.8s var(--ease)}
.js .tile:not(.in) img{transform:scale(1.14)}
@media(hover:hover){a.tile:hover img{transform:scale(1.04);transition-duration:.8s}}
.prints{display:flex;gap:clamp(8px,1vw,14px);overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding-inline:var(--gut);scrollbar-width:none;height:clamp(320px,52svh,520px)}
.prints::-webkit-scrollbar{display:none}
.print{flex:none;height:100%;aspect-ratio:var(--ar,.8);max-width:84vw;scroll-snap-align:start}
.print img{width:100%;height:100%;object-fit:cover}
@media(min-width:900px){.prints{height:clamp(420px,64svh,760px)}}
.cnt{position:absolute;right:10px;top:10px;font:500 11px/1 var(--mono);letter-spacing:.04em;background:rgba(255,255,255,.9);color:#111;padding:5px 7px;border-radius:4px}
.tag{position:absolute;left:0;bottom:0;max-width:92%;background:var(--deep);color:var(--on-deep);font-family:var(--display);font-weight:${d.weight};font-size:${caps ? '17px' : '15px'};line-height:1;padding:9px 14px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${up}${stretch}}
.strip-nav{display:flex;justify-content:flex-end;gap:10px;margin-top:18px}
.arrow{width:50px;height:50px;border-radius:50%;border:1.5px solid var(--line);background:transparent;color:var(--ink);font-size:20px;cursor:pointer;transition:background .2s,color .2s,border-color .2s}
.arrow:hover{background:var(--brand);color:var(--on-brand);border-color:var(--brand)}
@media(hover:none){.strip-nav{display:none}}
.grid4{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(8px,1.2vw,14px)}
.grid4 .tile{aspect-ratio:4/5}.grid4 .tile img{width:100%;height:100%;object-fit:cover}
.grid4.g3 .tile:first-child{grid-column:span 2;aspect-ratio:4/3}
@media(min-width:900px){.grid4.c4{grid-template-columns:repeat(4,minmax(0,1fr))}.grid4.c3{grid-template-columns:repeat(3,minmax(0,1fr))}.grid4.g3 .tile:first-child{grid-column:auto;aspect-ratio:4/5}}
.lb{margin:auto;border:0;padding:0;background:transparent;max-width:none;max-height:none;width:100%;height:100%;overflow:hidden;color:#f5efe6}
.lb[open]{display:flex;align-items:center;justify-content:center}
.lb::backdrop{background:rgba(10,7,5,.95)}
.lb figure{margin:0;text-align:center}
.lb img{max-height:80vh;max-width:min(92vw,900px);margin:0 auto;box-shadow:0 30px 80px rgba(0,0,0,.6)}
.lb figcaption{display:flex;justify-content:center;gap:16px;margin-top:14px;font-family:var(--display);font-size:24px;line-height:1;${up}${stretch}}
.lb .lb-n{opacity:.7}
.lb button{position:absolute;width:52px;height:52px;border-radius:50%;border:0;background:#f5efe6;color:#111;font-size:22px;cursor:pointer;display:grid;place-items:center}
.lb .x{top:18px;right:18px}.lb .pv{left:18px;top:50%;margin-top:-26px}.lb .nx{right:18px;top:50%;margin-top:-26px}
/* reviews */
.rating{display:flex;align-items:center;gap:.5em;flex-wrap:wrap}
.quotes{display:grid;gap:clamp(14px,2vw,24px)}
@media(min-width:900px){.quotes.q3{grid-template-columns:repeat(3,1fr)}.quotes.q2{grid-template-columns:repeat(2,1fr)}}
.quote{margin:0;background:var(--card);border-radius:var(--r-card);padding:clamp(24px,3vw,38px);display:grid;gap:22px;align-content:space-between;${t.rule ? 'border:1px solid var(--line);' : ''}}
.quote blockquote{margin:0;font-size:var(--s1);line-height:1.45}
.quote blockquote::before{content:"“";display:block;font-family:var(--display);font-size:3.6rem;line-height:.7;height:.42em;color:var(--brand-ink)}
.quote figcaption{display:grid;gap:6px;font-size:var(--s-1);color:var(--muted)}.quote figcaption b{color:var(--ink);font-weight:600}
.reviews-summary .wrap{display:grid;gap:clamp(28px,5vw,72px)}
@media(min-width:900px){.reviews-summary .wrap{grid-template-columns:.75fr 1.25fr;align-items:start}}
.score .big{font-family:var(--display);font-size:clamp(6.5rem,4rem + 8vw,10.5rem);line-height:.82;font-weight:${d.weight};letter-spacing:-.03em;${stretch}}
.score .stars{margin-top:14px}.score .stars i{width:22px;height:22px}
.score .muted{margin-top:10px}
/* about */
.about-img .pol{width:min(100%,460px);margin-inline:auto}
.about-img .plain,.about-img .vf{max-width:560px}
.about-text{display:grid;gap:20px;max-width:54ch}
.about-text p{font-size:var(--s1);line-height:1.55;color:color-mix(in srgb,var(--ink) 84%,var(--bg))}
.statement{font-family:var(--display);font-size:${caps ? 'clamp(2.4rem,1.2rem + 4.2vw,5.6rem)' : 'clamp(2.2rem,1.2rem + 3.4vw,4.8rem)'};line-height:${caps ? '.95' : '1.04'};letter-spacing:${d.tracking};font-weight:${d.weight};margin-bottom:1.6rem;max-width:22ch;${up}${stretch}}
.about-statement .lede{max-width:52ch}
/* steps: outline numerals that fill in */
.step-list{list-style:none;margin:0;padding:0;display:grid;gap:clamp(28px,3vw,40px)}
@media(min-width:760px){.step-list.n2,.step-list.n4{grid-template-columns:repeat(2,1fr)}.step-list.n3{grid-template-columns:repeat(3,1fr)}}
@media(min-width:1100px){.step-list.n4{grid-template-columns:repeat(4,1fr)}}
.step-list li{display:grid;gap:12px;align-content:start;padding-top:20px;border-top:3px solid var(--ink)}
.sn{display:block;font-style:normal;font-family:var(--display);font-weight:${d.weight};font-size:clamp(72px,8.6vw,132px);line-height:.85;color:var(--brand-ink);${stretch}transition:color .8s .35s}
.js .step-list li:not(.in) .sn{color:transparent;-webkit-text-stroke:2px var(--brand-ink)}
.step-list h3{font-size:${caps ? 'clamp(26px,2.4vw,36px)' : 'var(--s2)'};margin-top:8px}
.step-list p{color:var(--muted);max-width:30em}
.steps-cta{margin-top:clamp(36px,5vw,56px)}
/* location */
.loc-info{display:grid;gap:18px;max-width:540px}
.addr{display:flex;gap:10px;align-items:flex-start;font-size:var(--s1);line-height:1.4}.addr svg{width:24px;height:24px;flex:none;color:var(--brand-ink);margin-top:3px}
.hours{border-collapse:collapse;width:100%;font-size:var(--s0)}
.hours caption{text-align:left;margin-bottom:10px}
.hours th,.hours td{padding:10px 0;border-bottom:1px solid var(--line);text-align:left;font-weight:400}
.hours td{text-align:right;font-variant-numeric:tabular-nums;color:var(--muted)}
.map{border-radius:var(--r-card);overflow:hidden;aspect-ratio:4/3;background:var(--surface);border:1px solid var(--line)}
.location-card .loc-info{background:var(--deep);color:var(--on-deep);border-radius:var(--r-card);padding:clamp(28px,5vw,56px);max-width:none;--ink:var(--on-deep);--muted:color-mix(in srgb,var(--on-deep) 70%,var(--deep));--line:color-mix(in srgb,var(--on-deep) 18%,var(--deep));--brand-ink:var(--acc-d)}
.mapcard{position:relative;display:block;text-decoration:none;color:var(--ink);background:${dark ? 'var(--surface)' : 'color-mix(in srgb,var(--surface) 70%,var(--line))'}!important}
.mc-grid{position:absolute;inset:-30%;transform:rotate(-14deg);background:linear-gradient(90deg,transparent calc(50% - 7px),var(--bg) calc(50% - 7px),var(--bg) calc(50% + 7px),transparent calc(50% + 7px)) 0 0/210px 100%,linear-gradient(0deg,transparent calc(50% - 5px),var(--bg) calc(50% - 5px),var(--bg) calc(50% + 5px),transparent calc(50% + 5px)) 0 0/100% 150px,linear-gradient(90deg,color-mix(in srgb,var(--ink) 7%,transparent) 1px,transparent 1px) 0 0/42px 42px,linear-gradient(0deg,color-mix(in srgb,var(--ink) 7%,transparent) 1px,transparent 1px) 0 0/42px 42px}
.mc-pin{position:absolute;left:50%;top:44%;width:26px;height:26px;margin:-26px 0 0 -13px;border-radius:50% 50% 50% 0;background:var(--brand);transform:rotate(-45deg);box-shadow:0 10px 20px -8px rgba(0,0,0,.5)}
.mc-pin::after{content:"";position:absolute;inset:8px;border-radius:50%;background:var(--on-brand)}
.mc-label{position:absolute;left:50%;top:calc(44% + 14px);transform:translateX(-50%);display:grid;justify-items:center;gap:1px;padding:10px 16px;max-width:86%;background:var(--card);border-radius:12px;box-shadow:0 14px 34px -16px rgba(0,0,0,.4);font-size:var(--s-1);color:var(--muted);text-align:center}
.mc-label b{font-family:var(--display);font-weight:${Math.min(700, d.weight)};font-size:1.05rem;color:var(--ink);${up}${stretch}}
.mc-open{position:absolute;right:14px;bottom:14px;padding:9px 14px;border-radius:999px;background:var(--brand);color:var(--on-brand);font:600 .85rem/1 var(--body)}
/* faq */
.faq-in{display:grid;gap:clamp(28px,4vw,48px)}
@media(min-width:900px){.faq-in{grid-template-columns:.85fr 1.15fr;align-items:start}.faq-head{position:sticky;top:96px}}
.faq-head{display:grid;gap:16px}
.faq details{border-bottom:1px solid var(--line)}.faq details:first-child{border-top:1px solid var(--line)}
.faq summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:20px;padding:22px 0;font-size:var(--s1);font-weight:500;line-height:1.35}
.faq summary::-webkit-details-marker{display:none}
.plus{width:22px;height:22px;flex:none;position:relative;transition:transform .35s var(--ease);color:var(--brand-ink)}.plus::before,.plus::after{content:"";position:absolute;inset:50% 0 auto;height:2px;margin-top:-1px;background:currentColor}.plus::after{transform:rotate(90deg)}
details[open] .plus{transform:rotate(45deg)}
.faq details p{padding:0 0 24px;color:var(--muted);max-width:60ch}
/* the closer: huge type on the accent (or dark) block */
.closer{padding-block:clamp(72px,10vw,150px)}
.closer .wrap{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:28px 56px}
.closer-h{font-size:var(--s5);line-height:${caps ? '.86' : '.92'};max-width:${caps ? '13ch' : '14ch'}}
.closer-side{display:grid;gap:22px;max-width:26em;padding-bottom:.6em}
.closer-side>p:first-child:not(.btns){font-size:var(--s1);line-height:1.45;font-weight:500}
/* footer */
.foot{background:var(--deep);color:var(--on-deep);padding-top:clamp(48px,6vw,72px);overflow:hidden;--ink:var(--on-deep);--muted:color-mix(in srgb,var(--on-deep) 64%,var(--deep));--line:color-mix(in srgb,var(--on-deep) 16%,var(--deep));--brand-ink:var(--acc-d)}
.tone-deep+.foot,.closer.tone-deep~.foot{border-top:1px solid var(--line)}
.foot-top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:8px 32px}
.foot .brand{font-size:${caps ? '2rem' : '1.7rem'}}
.foot-links{display:flex;flex-wrap:wrap;gap:6px 26px;margin-top:22px;font-size:.95rem}
.foot-links a,.foot-links>span{display:inline-flex;align-items:center;gap:8px;min-height:40px;text-decoration:none}
.foot-links a:hover{color:var(--brand-ink)}
.foot-links svg{width:18px;height:18px;flex:none;color:var(--brand-ink)}
.foot .fine{margin-top:26px;padding-block:22px;border-top:1px solid var(--line);color:var(--muted);font-size:var(--s-1)}
.foot .fine a{text-decoration:none}.foot .fine a:hover{text-decoration:underline}
.ghost{margin:0;padding-inline:var(--gut);font-family:var(--display);font-weight:${d.weight};font-size:min(calc((100vw - 2 * var(--gut)) * var(--gw)),26rem);line-height:.8;white-space:nowrap;color:var(--on-deep);opacity:.07;letter-spacing:${caps ? '0' : '-.03em'};transform:translateY(.1em);pointer-events:none;${up}${stretch}}
/* the floating pill and the order bar */
.float-wa{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(16px + env(safe-area-inset-bottom));z-index:40;display:inline-flex;align-items:center;gap:.55em;min-height:52px;padding:0 22px;border-radius:999px;background:var(--brand);color:var(--on-brand);font:600 .95rem/1 var(--body);text-decoration:none;box-shadow:0 16px 34px -14px rgba(0,0,0,.55);transform:translateY(calc(100% + 40px));visibility:hidden;transition:transform .45s var(--ease),visibility 0s .45s}
.float-wa svg{width:22px;height:22px}
.float-wa.on{transform:none;visibility:visible;transition:transform .45s var(--ease)}
.ordering .float-wa{display:none}
.obar{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));z-index:41;display:flex;align-items:center;gap:14px;width:max-content;max-width:calc(100vw - 24px);padding:8px 8px 8px 20px;background:var(--deep);color:var(--on-deep);border-radius:${square ? '4px' : '999px'};box-shadow:0 20px 44px -16px rgba(0,0,0,.6);transform:translate(-50%,calc(100% + 40px));visibility:hidden;transition:transform .45s var(--ease),visibility 0s .45s}
.obar.on{transform:translate(-50%,0);visibility:visible;transition:transform .45s var(--ease)}
.obar p{margin:0;white-space:nowrap}.obar b{font-family:var(--display);font-size:1.4rem;color:var(--acc-d)}
.o-clear{background:none;border:0;color:inherit;opacity:.7;font:500 .85rem var(--body);cursor:pointer;text-decoration:underline}
.obar .btn{min-height:46px}
/* motion: things move into place; nothing is ever hidden at rest */
.js .rv{transform:translateY(30px);transition:transform .9s var(--ease) var(--d,0s)}
.js .rv.in{transform:none}
@media(prefers-reduced-motion:reduce){.js .rv,.js .tile:not(.in) img{transform:none;transition:none}.js .step-list li:not(.in) .sn{color:var(--brand-ink);-webkit-text-stroke:0}
.ticker .track{animation:none;width:auto}.ticker ul{flex-wrap:wrap;justify-content:center;padding-inline:var(--gut)}.ticker ul[aria-hidden]{display:none}.panel,.btn,.float-wa,.obar{transition:none}}
`.replace(/\n/g, '');
}
