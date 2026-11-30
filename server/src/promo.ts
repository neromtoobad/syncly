// The promo style of Motion Ad: full-frame scenes from designed templates (assets/promo), filled from a
// storyboard the Producer writes as JSON. The model chooses the order, the words, the accent word, the colours and
// which photo goes where; the templates own the layout and the house style (light paper ground, one accent, a display
// face plus a mono, beat-locked motion, one transition family per film, the logo end card). This module prepares the
// photos, cleans the storyboard (lengths in beats, a hook first and the call to action last, only photos that exist
// and fit their words) and writes the scene page the renderer plays.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ffmpeg } from './media.ts';
import { DATA_DIR } from './config.ts';

const KIT = new URL('../assets/promo/', import.meta.url).pathname;
const REEL = new URL('../assets/reel/', import.meta.url).pathname;

// One display face plus one mono per film (the house pairs), bundled in assets/promo/fonts and loaded from the scene
// folder, so a render never fetches a font from the network and never silently changes face. `serif` puts the accent
// word in the italic serif. "playful" is kept for old boards and maps to the friendly grotesk (no rounded type).
type FontFile = [family: string, file: string, weight: string, style: 'normal' | 'italic'];
type FontSet = { display: string; weight: number; body: string; mono: string; accentFace?: string; serif?: boolean; files: FontFile[]; label: string };
const INTER: FontFile = ['Inter Tight', 'InterTight.woff2', '100 900', 'normal'], JET: FontFile = ['JetBrains Mono', 'JetBrainsMono.woff2', '100 800', 'normal'];
const HOST: FontFile = ['Host Grotesk', 'HostGrotesk.woff2', '300 800', 'normal'], GEIST: FontFile = ['Geist', 'Geist.woff2', '100 900', 'normal'], GMONO: FontFile = ['Geist Mono', 'GeistMono.woff2', '100 900', 'normal'];
const ISERIF: FontFile[] = [['Instrument Serif', 'InstrumentSerif-Regular.ttf', '400', 'normal'], ['Instrument Serif', 'InstrumentSerif-Italic.ttf', '400', 'italic']];
export const FONTS: Record<'bold' | 'modern' | 'clean' | 'premium' | 'playful', FontSet> = {
  bold: { label: 'Inter Tight + JetBrains Mono: tight, confident sans (shops, electronics, fashion, services)', display: 'Inter Tight', weight: 800, body: 'Inter Tight', mono: 'JetBrains Mono', files: [INTER, JET] },
  modern: { label: 'Host Grotesk + Geist Mono: warm, friendly grotesk (food, beauty, kids, everyday)', display: 'Host Grotesk', weight: 800, body: 'Host Grotesk', mono: 'Geist Mono', files: [HOST, GMONO] },
  clean: { label: 'Geist + Geist Mono: calm and precise (clinics, finance, tech, professional services)', display: 'Geist', weight: 700, body: 'Geist', mono: 'Geist Mono', files: [GEIST, GMONO] },
  premium: { label: 'Instrument Serif + Geist Mono, accent word in italic serif: elegant (restaurants, fashion, beauty, events)', display: 'Instrument Serif', weight: 400, body: 'Geist', mono: 'Geist Mono', accentFace: 'Instrument Serif', serif: true, files: [...ISERIF, GEIST, GMONO] },
  playful: { label: 'kept for old boards', display: 'Host Grotesk', weight: 800, body: 'Host Grotesk', mono: 'Geist Mono', files: [HOST, GMONO] },
};
export type FontKey = keyof typeof FONTS;
/** The font choices offered to the storyboard model (playful is only an alias). */
export const FONT_CHOICES = (['bold', 'modern', 'clean', 'premium'] as FontKey[]).map((k) => `"${k}" (${FONTS[k].label})`).join(', ');

export type Scene =
  | { type: 'hook'; eyebrow?: string; lines: string[]; tone?: 'light' | 'accent' | 'dark'; photo?: string }
  | { type: 'product'; photo: string; tag?: string; title: string; price?: string }
  | { type: 'showcase'; photo: string; tag?: string; title: string; note?: string; price?: string }
  | { type: 'grid'; photos: string[]; title: string; items?: string[] }
  | { type: 'list'; title: string; items: string[] }
  | { type: 'points'; title: string; points: string[]; photo?: string }
  | { type: 'statement'; text: string; tone?: 'dark' | 'accent' | 'light' }
  | { type: 'price'; label?: string; price: string; note?: string }
  | { type: 'cta'; headline?: string; action: string; sub?: string; brand?: string };
/** What a photo shows, as the storyboard model labelled it from the thumbnail: only "product" pictures (what the
 *  business sells: dishes, goods, the work) may open the ad, carry a product title or sit in the range grid. */
export type PhotoKind = 'product' | 'people' | 'venue' | 'flyer' | 'other';
export type Storyboard = { font?: FontKey; palette?: { accent?: string; dark?: string; light?: string }; photos?: Record<string, { shows?: string; kind?: PhotoKind }>; scenes: (Scene & { dur?: number })[] };
export type Photo = { name: string; about: string; cut: boolean; kind?: PhotoKind; shows?: string };

// How many beats each kind of scene wants before scaling to the ad's length: enough for its events (one every beat or
// half beat) and no more, so nothing sits still. The call to action gets its events plus a 2 s hold on top.
const WANT: Record<Exclude<Scene['type'], 'cta'>, (s: any) => number> = {
  hook: (s) => (s.lines.join(' ').split(' ').length > 6 ? 5 : 4), product: (s) => (s.price ? 6 : 5), showcase: () => 6,
  grid: (s) => (s.items?.length ? 6 : 4), list: (s) => s.items.length + 2, points: (s) => s.points.length + (s.photo ? 3 : 2),
  statement: () => 4, price: () => 4,
};
const cap = (s: unknown, n: number) => { const t = String(s ?? '').replace(/\*/g, '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
/** Keep one "*accent*" group (the first), drop stray asterisks, and cap the visible length. */
const oneAccent = (t: string) => { const m = /\*([^*]+)\*/.exec(t); if (!m || !m[1].trim()) return t.replace(/\*/g, ''); return `${t.slice(0, m.index).replace(/\*/g, '')}*${m[1].trim()}*${t.slice(m.index + m[0].length).replace(/\*/g, '')}`; };
const capA = (s: unknown, n: number) => { const t = oneAccent(String(s ?? '').replace(/\s+/g, ' ').trim()); return t.replace(/\*/g, '').length > n ? cap(t, n) : t; };
const HEX = /^#[0-9a-f]{6}$/i;

// ---- colour: a light paper ground, near-black ink, and the brand accent darkened until it reads on the paper
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c: number[]) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const lum = (h: string) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (a: string, b: string, t: number) => { const A = rgb(a), Bc = rgb(b); return hex(A.map((v, i) => v + (Bc[i] - v) * t)); };
const sat = (h: string) => { const c = rgb(h); return (Math.max(...c) - Math.min(...c)) / 255; };
export function housePalette(p: { accent?: string; dark?: string; light?: string }, brand?: string) {
  const light = HEX.test(p.light ?? '') && lum(p.light!) > 0.82 && sat(p.light!) < 0.12 ? p.light! : '#f4f2ec';
  const dark = HEX.test(p.dark ?? '') && lum(p.dark!) < 0.04 ? p.dark! : '#141414';
  const raw = HEX.test(p.accent ?? '') ? p.accent! : HEX.test(brand ?? '') ? brand! : '#b5651d';
  let accent = raw;
  // accent words only ever appear in display type (7.5u and up), where 3:1 is the large-text bar: darken only that far
  for (let i = 1; i <= 24 && contrast(accent, light) < 3; i++) accent = mix(raw, '#000000', i * 0.04);
  let accentOnDark = raw;
  for (let i = 1; i <= 24 && contrast(accentOnDark, dark) < 3; i++) accentOnDark = mix(raw, '#ffffff', i * 0.04);
  // fills (tag blocks, the logo tile, rings, ticks) keep the brand colour itself, with dark or light type on it, whichever
  // reads better; only accent TEXT on the paper is darkened (to 3:1, display sizes only). A fill too pale to see on the paper is deepened.
  let fill = raw;
  for (let i = 1; i <= 24 && contrast(fill, light) < 1.6; i++) fill = mix(raw, '#000000', i * 0.04);
  const onAccent = contrast(dark, fill) >= contrast(light, fill) ? dark : light;
  return { accent, fill, dark, light, onAccent, accentOnDark, brand: raw };
}

/** A cut-out (transparent) or a shot on a white background: a product picture rather than a scene. */
async function isCutout(buf: Buffer): Promise<boolean> {
  const raw = await ffmpeg({ in: buf }, (f, o) => ['-i', f.in, '-vf', 'scale=32:32,format=rgba', '-f', 'rawvideo', o], 'raw');
  let plain = 0;
  for (const [x, y] of [[0, 0], [31, 0], [0, 31], [31, 31], [16, 0], [0, 16], [31, 16], [16, 31]]) {
    const i = (y * 32 + x) * 4;
    if (raw[i + 3] < 30 || (raw[i] > 232 && raw[i + 1] > 232 && raw[i + 2] > 232)) plain++;
  }
  return plain >= 6;
}

/** A QR code, barcode or flat black-and-white graphic rather than a picture of something: almost every pixel is
 *  near black or near white and there's no colour. Kept out of ads. */
export async function looksLikeCode(buf: Buffer): Promise<boolean> {
  const raw = await ffmpeg({ in: buf }, (f, o) => ['-i', f.in, '-vf', 'scale=48:48,format=rgba', '-f', 'rawvideo', o], 'raw');
  let bw = 0, black = 0, colour = 0, n = 0;
  for (let i = 0; i < raw.length; i += 4) {
    if (raw[i + 3] < 30) continue;
    n++;
    const r = raw[i], g = raw[i + 1], b = raw[i + 2], hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    if (hi - lo > 40) colour++;
    if (hi < 60) { bw++; black++; } else if (lo > 200) bw++;
  }
  return n > 0 && bw / n > 0.8 && black / n > 0.15 && colour / n < 0.05;
}

/** Photos for the scene folder: cut-outs stay PNG (transparency), the rest become JPEGs; logos are kept small. */
export async function preparePhoto(buf: Buffer, name: string, about: string, maxW = 1400): Promise<{ photo: Photo; file: { name: string; buf: Buffer } }> {
  const cut = await isCutout(buf).catch(() => false);
  const fname = `${name}.${cut ? 'png' : 'jpg'}`;
  const out = cut
    ? await ffmpeg({ in: buf }, (f, o) => ['-i', f.in, '-vf', `scale='min(${maxW},iw)':-2:flags=lanczos,format=rgba`, '-frames:v', '1', o], 'png')
    : await ffmpeg({ in: buf }, (f, o) => ['-i', f.in, '-vf', `scale='min(${maxW},iw)':-2:flags=lanczos,format=yuvj420p`, '-q:v', '3', '-frames:v', '1', o], 'jpg');
  return { photo: { name: fname, about, cut }, file: { name: fname, buf: out } };
}

/** Make a storyboard safe to render: known scene types, short copy with at most one accent group, real photos in the
 *  right places, a hook first, the CTA last, every cut and every event on the music's beat, and the lengths adding up
 *  to whole bars. Content rules, enforced here rather than trusted to the model:
 *  - only pictures of what the business sells open the ad, carry a product title or fill the range grid; a photo of
 *    the venue may only sit beside the points (and only when no product is left); people and flyers never appear;
 *  - no photo is shown twice while an unused one remains;
 *  - the button text is the order's call to action; the small line under it never adds an address or number. */
export function cleanStoryboard(sb: Storyboard, o: { seconds: number; photos: Photo[]; cta: string; business: string; brandColour?: string; beat?: number; website?: string }): Storyboard & { scenes: (Scene & { dur: number })[]; palette: ReturnType<typeof housePalette> } {
  // a photo reference counts if it names a file we have, with or without the extension, in any case, or by its number
  const stem = (x: string) => x.toLowerCase().replace(/\.(png|jpe?g|webp)$/, '').replace(/[\s_]+/g, '-');
  const byStem = new Map(o.photos.map((p) => [stem(p.name), p.name]));
  const pic = (p: unknown): string | undefined => {
    if (typeof p !== 'string' || !p.trim()) return undefined;
    const k = stem(p.trim());
    return byStem.get(k) ?? byStem.get(k.replace(/^(photo|site|image|picture)-?(\d+)$/, (_, a, n) => `${a === 'site' ? 'site' : 'photo'}-${n}`)) ?? undefined;
  };
  // what each photo shows: the model's labels from the thumbnails (by file name), else what the caller knew
  const KINDS: PhotoKind[] = ['product', 'people', 'venue', 'flyer', 'other'];
  const labels = new Map<string, PhotoKind>();
  for (const [k, v] of Object.entries(sb?.photos ?? {})) { const n = pic(k); if (n && KINDS.includes(v?.kind as PhotoKind)) labels.set(n, v!.kind as PhotoKind); }
  const kindOf = (n: string) => labels.get(n) ?? o.photos.find((p) => p.name === n)?.kind ?? 'product';
  const sells = (n?: string) => !!n && kindOf(n) === 'product';
  const besideOk = (n?: string) => !!n && (kindOf(n) === 'product' || kindOf(n) === 'venue'); // never people or a flyer

  const out: Scene[] = [];
  for (const raw of (Array.isArray(sb?.scenes) ? sb.scenes : []).slice(0, 9) as any[]) {
    switch (raw?.type) {
      case 'hook': { const lines = (Array.isArray(raw.lines) ? raw.lines : [raw.text]).map((l: unknown) => capA(l, 22)).filter((l: string) => l.replace(/\*/g, '')).slice(0, 3); if (lines.length) out.push({ type: 'hook', eyebrow: cap(raw.eyebrow, 30) || undefined, lines }); break; }
      case 'product': case 'showcase': {
        const photo = pic(raw.photo), title = capA(raw.title, 34);
        if (!title) break;
        if (!photo) { out.push({ type: 'statement', text: title, tone: 'light' }); break; }
        out.push(raw.type === 'product' ? { type: 'product', photo, tag: cap(raw.tag, 26) || undefined, title, price: cap(raw.price, 18) || undefined } : { type: 'showcase', photo, tag: cap(raw.tag, 26) || undefined, title, note: cap(raw.note, 90) || undefined, price: cap(raw.price, 18) || undefined });
        break;
      }
      case 'grid': { const photos = (Array.isArray(raw.photos) ? raw.photos : []).map(pic).filter(Boolean) as string[]; const title = capA(raw.title, 30); if (photos.length >= 2 && title) out.push({ type: 'grid', photos: [...new Set(photos)].slice(0, 4), title, items: (raw.items ?? []).map((x: unknown) => cap(x, 18)).filter(Boolean).slice(0, 6) }); else if (title && raw.items?.length) out.push({ type: 'list', title, items: raw.items.map((x: unknown) => cap(x, 30)).filter(Boolean).slice(0, 5) }); break; }
      case 'list': { const items = (raw.items ?? []).map((x: unknown) => cap(x, 30)).filter(Boolean).slice(0, 5); if (items.length >= 2) out.push({ type: 'list', title: capA(raw.title, 30), items }); break; }
      case 'points': { const points = (raw.points ?? []).map((x: unknown) => cap(x, 32)).filter(Boolean).slice(0, 4); if (points.length >= 2) out.push({ type: 'points', title: capA(raw.title, 30), points, photo: pic(raw.photo) }); break; }
      case 'statement': { const text = capA(raw.text, 40); if (text) out.push({ type: 'statement', text, tone: ['dark', 'accent', 'light'].includes(raw.tone) ? raw.tone : 'light' }); break; }
      case 'price': { const price = cap(raw.price, 16); if (price) out.push({ type: 'price', label: cap(raw.label, 32) || undefined, price, note: cap(raw.note, 40) || undefined }); break; }
      case 'cta': break; // the call to action is set from the order below, never invented
    }
  }
  if (out[0]?.type !== 'hook') out.unshift({ type: 'hook', lines: [cap(o.business, 22)], eyebrow: undefined });
  // the hook carries one accent group in all; with none marked, the last word lands as the accent
  const hook = out[0] as Extract<Scene, { type: 'hook' }>;
  let seen = false;
  hook.lines = hook.lines.map((l) => { if (seen) return l.replace(/\*/g, ''); if (/\*/.test(l)) seen = true; return l; });
  if (!seen) { const last = hook.lines.length - 1; hook.lines[last] = hook.lines[last].replace(/(\S+)$/, '*$1*'); }
  // dark is one deliberate beat at most
  let dark = 0;
  for (const x of out as any[]) if (x.type === 'statement' && x.tone === 'dark' && dark++) x.tone = 'light';

  // the owner's own photos first (they chose them), then product cut-outs, then the rest; only product pictures
  const own = (p: { name: string }) => /^photo-/.test(p.name);
  const ranked = [...o.photos].filter((p) => sells(p.name)).sort((a, b) => Number(own(b)) - Number(own(a)) || Number(b.cut) - Number(a.cut));
  const used = () => new Set(out.flatMap((x: any) => [x.photo, ...(x.photos ?? [])].filter(Boolean)));
  const free = (pred: (p: Photo) => boolean = () => true) => ranked.find((p) => !used().has(p.name) && pred(p));
  // a people, venue or flyer photo never carries a product: swap in an unused product picture, else keep the words
  for (let i = 0; i < out.length; i++) {
    const x = out[i] as any;
    if ((x.type === 'product' || x.type === 'showcase') && !sells(x.photo)) { const f = free(); if (f) x.photo = f.name; else out[i] = { type: 'statement', text: x.title, tone: 'light' }; }
    if (x.type === 'grid') { x.photos = x.photos.filter(sells); if (x.photos.length < 2) out[i] = x.items?.length ? { type: 'list', title: x.title, items: x.items.map((y: string) => cap(y, 30)).slice(0, 5) } : { type: 'statement', text: x.title, tone: 'light' }; }
    if (x.type === 'points' && x.photo && !besideOk(x.photo)) x.photo = undefined;
  }
  // pictures sell: with photos to hand, at least three scenes (or one per photo) show them. Text-only scenes after the
  // hook become product scenes with the best unused photos (product cut-outs first), keeping their words.
  const wantPhotos = Math.min(3, ranked.length);
  const photoScenes = () => out.filter((x: any) => x.photo || x.photos?.length).length;
  for (let i = 1; i < out.length && photoScenes() < wantPhotos; i++) {
    const x = out[i] as any;
    if (x.photo || x.photos || x.type === 'points' || x.type === 'price' || (x.type === 'statement' && x.tone === 'dark')) continue;
    const f = free();
    if (!f) break;
    const words = x.type === 'statement' ? x.text : x.type === 'list' ? x.title : '';
    if (!words) continue;
    out[i] = i % 2 ? { type: 'product', photo: f.name, title: capA(words, 34), tag: x.type === 'list' ? cap(x.items?.[0], 26) || undefined : undefined } : { type: 'showcase', photo: f.name, title: capA(words, 34), note: x.type === 'list' ? cap((x.items ?? []).join(' · '), 90) || undefined : undefined };
  }
  // the opening shows the product from frame 0: the best product photo the next scenes don't show (never people)
  // (with every photo already used, one the next scene doesn't show, best one that only appears as a grid tile)
  if (ranked.length) {
    const next = new Set([(out[1] as any)?.photo, ...((out[1] as any)?.photos ?? [])].filter(Boolean));
    const big = new Set(out.slice(1).flatMap((x: any) => (x.photo ? [x.photo] : [])));
    const f = free((p) => !p.cut) ?? free() ?? ranked.find((p) => !next.has(p.name) && !big.has(p.name) && !p.cut) ?? ranked.find((p) => !next.has(p.name) && !big.has(p.name)) ?? ranked.find((p) => !next.has(p.name));
    if (f) hook.photo = f.name;
  }
  // a product photo the owner sent always makes it on screen
  const firstOwn = ranked.find(own);
  if (firstOwn && !used().has(firstOwn.name)) { const sc = out.find((x: any) => (x.type === 'product' || x.type === 'showcase') && x.photo && !own({ name: x.photo })) as any; if (sc) sc.photo = firstOwn.name; }
  // the range in one frame: with 4 or more product photos and no grid yet, a grid right after the opening product
  if (ranked.length >= 4 && !out.some((x) => x.type === 'grid')) {
    const pool = [...ranked.filter((p) => !used().has(p.name) && !p.cut), ...ranked.filter((p) => !used().has(p.name) && p.cut), ...ranked.filter((p) => used().has(p.name))].slice(0, 4).map((p) => p.name);
    const list = (sb?.scenes ?? []).find((x: any) => x?.type === 'list' || x?.type === 'grid') as any;
    out.splice(Math.min(2, out.length), 0, { type: 'grid', photos: pool, title: capA(list?.title, 30) || cap(`More from ${o.business}`, 30), items: (list?.items ?? []).map((x: unknown) => cap(x, 18)).filter(Boolean).slice(0, 6) });
  }
  // still short (every scene was points or a price): add product scenes before the call to action
  while (photoScenes() < wantPhotos) {
    const f = free();
    if (!f) break;
    out.splice(Math.max(1, out.length), 0, { type: 'product', photo: f.name, title: cap((f.shows ?? f.about).replace(/^(their own (product )?photo \d+|from their website: |a picture from their website)/i, '').trim() || o.business, 34) });
  }

  // no photo twice while an unused one remains: walk the scenes in order and swap repeats for unused pictures
  const shown = new Set<string>();
  const spare = (wasCut: boolean) => ranked.find((p) => !shown.has(p.name) && !out.some((y: any) => y.photo === p.name || y.photos?.includes(p.name)) && p.cut === wasCut) ?? ranked.find((p) => !shown.has(p.name) && !out.some((y: any) => y.photo === p.name || y.photos?.includes(p.name)));
  for (const x of out as any[]) {
    if (x.photo) { if (shown.has(x.photo)) { const f = spare(!!o.photos.find((p) => p.name === x.photo)?.cut); if (f) x.photo = f.name; else if (x.type === 'points' || x.type === 'hook') x.photo = undefined; } if (x.photo) shown.add(x.photo); }
    if (x.photos) { x.photos = x.photos.map((n: string) => { if (!shown.has(n)) return n; const f = spare(!!o.photos.find((p) => p.name === n)?.cut); return f ? f.name : n; }); x.photos = [...new Set(x.photos as string[])]; x.photos.forEach((n: string) => shown.add(n)); }
  }
  // the points photo, if still empty: an unused product photo, else (only then) an unused picture of the place; never
  // people (a crowd or a couple doesn't say why to buy), else the reasons stand alone in big type
  const pts = out.find((x) => x.type === 'points') as any;
  if (pts && !pts.photo) { const f = ranked.find((p) => !shown.has(p.name)) ?? o.photos.find((p) => !shown.has(p.name) && besideOk(p.name)); if (f) { pts.photo = f.name; shown.add(f.name); } }

  const ctaIn = (sb?.scenes ?? []).find((x: any) => x?.type === 'cta') as any;
  // the small line under the action never carries a web address or phone number the order doesn't have (a model once
  // "corrected" a dead website into another address)
  const known = `${o.cta} ${o.website ?? ''}`.toLowerCase().replace(/\s+/g, '');
  const subRaw = cap(ctaIn?.sub, 44);
  const subOk = !((subRaw.match(/(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:com|ng|net|org|site|co|store|shop|africa|io)\b/gi) ?? []).some((u) => !known.includes(u.toLowerCase().replace(/^https?:\/\/(www\.)?|^www\./, ''))) || (subRaw.match(/\d[\d\s-]{6,}\d/g) ?? []).some((n) => !known.includes(n.replace(/\D/g, ''))));
  out.push({ type: 'cta', headline: capA(ctaIn?.headline, 30) || undefined, action: cap(o.cta || ctaIn?.action || `Visit ${o.business}`, 46), sub: (subOk && subRaw) || undefined, brand: cap(o.business, 30) });

  // lengths in beats: the whole ad is whole bars; the call to action gets its events (3.5 beats) plus a 2 s hold;
  // every other scene gets what its events need, scaled to fill, at least 3 beats (and 1.4 s) each
  const beat = o.beat ?? 0.5;
  const bars = Math.max(4, Math.round(o.seconds / (4 * beat)));
  const T = bars * 4;
  const ctaBeats = Math.ceil((3.5 * beat + 0.2 + 2.0) / beat);
  const minB = Math.max(3, Math.ceil(1.4 / beat));
  while (out.length > 2 && (out.length - 1) * minB > T - ctaBeats) out.splice(out.length - 2, 1);
  const body = out.slice(0, -1), R = T - ctaBeats;
  const want = body.map((s) => WANT[s.type as Exclude<Scene['type'], 'cta'>](s));
  const sum = want.reduce((a, b) => a + b, 0);
  const exact = want.map((w) => Math.max(minB, (w * R) / sum));
  const beats = exact.map(Math.floor);
  let left = R - beats.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  for (let k = 0; left > 0; k++, left--) beats[order[k % order.length]]++;
  for (let i = beats.length - 1; left < 0 && i >= 0; i--) { const take = Math.min(-left, beats[i] - minB); if (take > 0) { beats[i] -= take; left += take; } }
  const durs = [...beats, ctaBeats + left].map((b) => Math.round(b * beat * 1e6) / 1e6);

  const pal = housePalette(sb?.palette ?? {}, o.brandColour);
  return {
    font: sb?.font && sb.font in FONTS ? sb.font : 'bold',
    palette: pal,
    scenes: out.map((s, i) => ({ ...s, dur: durs[i] })),
  };
}

// The soundtrack changes from ad to ad: eight styles (harmony, arpeggio, instruments, groove, swing), each in a random
// key, never one of the last few used. The tempo stays at 120 BPM so every cut lands on the beat; the groove changes the feel.
export const MUSIC = {
  sunny: { label: 'Sunny Afro', prog: ['F', 'G', 'C', 'Am'], style: { arp: 'skip', pluck: 'marimba', pad: 'warm', drums: 'afro', swing: 0.12 }, mood: /warm|playful|fun|food|happy|cheer/ },
  highlife: { label: 'Highlife', prog: ['C', 'F', 'G', 'C'], style: { arp: 'call', pluck: 'marimba', pad: 'organ', drums: 'afro', swing: 0.18 }, mood: /warm|playful|party|food|lively|festive/ },
  logdrum: { label: 'Log Drum', prog: ['Am', 'Dm', 'G', 'C'], style: { arp: 'skip', pluck: 'keys', pad: 'warm', drums: 'piano', swing: 0.1 }, mood: /bold|street|fashion|young|night|party|cool/ },
  night: { label: 'Night Drive', prog: ['Am', 'F', 'C', 'G'], style: { arp: 'up', pluck: 'bright', pad: 'saw', drums: 'four' }, mood: /bold|energetic|modern|tech|fast|power/ },
  bounce: { label: 'Pop Bounce', prog: ['F', 'G', 'Em', 'Am'], style: { arp: 'classic', pluck: 'soft', pad: 'saw', drums: 'four' }, mood: /confident|bright|fresh|clean|modern/ },
  uplift: { label: 'Uplift', prog: ['C', 'G', 'Am', 'F'], style: { arp: 'up', pluck: 'soft', pad: 'saw', drums: 'half' }, mood: /hopeful|inspiring|confident|warm|friendly/ },
  gold: { label: 'Soft Gold', prog: ['C', 'Em', 'F', 'G'], style: { arp: 'sparse', pluck: 'keys', pad: 'warm', drums: 'half' }, mood: /calm|premium|elegant|soft|beauty|spa|gentle/ },
  lux: { label: 'Lux', prog: ['Dm', 'G', 'C', 'Am'], style: { arp: 'sparse', pluck: 'keys', pad: 'warm', drums: 'none' }, mood: /premium|luxury|calm|elegant|quiet/ },
} as const;
const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export type Music = { id: keyof typeof MUSIC; label: string; transpose: number; key: string };

/** A soundtrack style for this ad: suited to the mood when one fits, never one of the last three used. */
export function pickMusic(mood = ''): Music {
  const f = join(DATA_DIR, 'music-recent.json');
  let recent: string[] = [];
  try { if (existsSync(f)) recent = JSON.parse(readFileSync(f, 'utf8')); } catch { /* start fresh */ }
  const ids = Object.keys(MUSIC) as (keyof typeof MUSIC)[];
  const fresh = ids.filter((id) => !recent.slice(-3).includes(id));
  const pool = fresh.length ? fresh : ids;
  const weighted = pool.flatMap((id) => (MUSIC[id].mood.test(mood.toLowerCase()) ? [id, id, id] : [id]));
  const id = weighted[Math.floor(Math.random() * weighted.length)];
  const transpose = Math.floor(Math.random() * 10) - 4; // -4..+5 semitones: same style, a different key each time
  try { writeFileSync(f, JSON.stringify([...recent, id].slice(-8))); } catch { /* not remembering is fine */ }
  return { id, label: MUSIC[id].label, transpose, key: KEYS[(12 + transpose) % 12] };
}

/** Write the scene folder: the page, the engine, the score engine, the fonts (local files, never fetched at render)
 *  and the photos. Returns the page's path. `family` fixes the film's transition family (iris, whip or blur);
 *  otherwise the seed picks one. */
export function writePromo(dir: string, sb: ReturnType<typeof cleanStoryboard>, o: { size: [number, number]; fps: number; business: string; logo?: string; photos: Photo[]; files: { name: string; buf: Buffer }[]; music?: Music; bpm?: number; score?: Record<string, unknown>; seed?: number; family?: 'iris' | 'whip' | 'blur' }): string {
  const [W, H] = o.size, font = FONTS[(sb.font ?? 'bold') as FontKey] ?? FONTS.bold;
  for (const f of ['promo.js', 'promo.css']) copyFileSync(join(KIT, f), join(dir, f));
  mkdirSync(join(dir, 'fonts'), { recursive: true });
  for (const [, file] of font.files) copyFileSync(join(KIT, 'fonts', file), join(dir, 'fonts', file));
  const faces = font.files.map(([fam, file, w, st]) => `@font-face{font-family:'${fam}';src:url(fonts/${file});font-weight:${w};font-style:${st};font-display:block}`).join('\n');
  copyFileSync(join(REEL, 'score.js'), join(dir, 'score.js'));
  for (const f of o.files) writeFileSync(join(dir, f.name), f.buf);
  const ids = sb.scenes.map((_, i) => `s${i}`);
  const PROMO = {
    size: o.size, fps: o.fps, bpm: o.bpm ?? 120, palette: sb.palette, family: o.family,
    font: { display: font.display, body: font.body, mono: font.mono, accentFace: font.accentFace, weight: font.weight, serif: !!font.serif },
    brand: { name: o.business, logo: o.logo ?? null, logoCover: !!o.logo && !/\.png$/i.test(o.logo) }, cutouts: o.photos.filter((p) => p.cut).map((p) => p.name),
    // the motion grammar is picked per business (a hash of its name), so no two customers' videos move alike
    seed: o.seed ?? [...o.business].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7),
    scenes: sb.scenes.map((s, i) => ({ ...s, id: ids[i] })),
    score: (() => {
      const m = MUSIC[o.music?.id ?? 'bounce'], seconds = sb.scenes.reduce((a, x) => a + x.dur, 0), bars = Math.round(seconds / ((4 * 60) / (o.bpm ?? 120)));
      return {
        prog: m.prog, style: { ...m.style, transpose: o.music?.transpose ?? 0 },
        // a quiet first bar, the groove, a fuller second half, and a last bar that eases out
        sections: [[0, 'intro'], [1, 'groove'], [Math.ceil(bars / 2), 'lift'], [Math.max(2, bars - 1), 'outro']],
        hits: [{ state: ids[0], boom: 0.4, motif: [72, 76, 79] }, { state: ids[ids.length - 1], boom: 0.5, motif: [72, 76, 79, 84] }],
        musicLevel: 1, sfxLevel: 0.8, ...(o.score ?? {}),
      };
    })(),
  };
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${o.business.replace(/</g, '')}</title>
<style>${faces}</style>
<link rel="stylesheet" href="promo.css"><style>html,body{width:${W}px;height:${H}px}</style></head>
<body><div id="stage"></div>
<script>window.PROMO = ${JSON.stringify(PROMO).replace(/</g, '\\u003c')};</script>
<script src="score.js"></script><script src="promo.js"></script></body></html>`;
  const file = join(dir, 'index.html');
  writeFileSync(file, html);
  return file;
}
