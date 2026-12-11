// Content Kit: Product Photos + Social Media Posts + Flyers as one job on one photo pipeline. From 1–3 phone photos
// (or their Instagram, through the brand kit) the owner gets:
//   1. 5 product shots: 2 marketplace white-background (Jumia square, Jiji 4:3) and 3 lifestyle (feed, square, story);
//   2. a flyer or price list for WhatsApp Status, a square post and A4 (with a QR code to their WhatsApp);
//   3. 4 designed posts, each as a 4:5 feed post and a 9:16 story, with a hook, their logo, a price only when it is
//      sourced, and how to order;
//   4. 7 days of captions for Instagram, WhatsApp Status and TikTok/Facebook.
// The photo pipeline is Product Photo Studio's: the Analyst fingerprints each photo (what it is, every word on the label,
// colours, shape) → the Illustrator restages it, every prompt opening with that fingerprint → code finishes each shot
// to size → the Auditor compares it with the owner's photo side by side, and code decides. Cost is held to a $1 job:
// Nano Banana Pro only for the 2 hero shots, the cheaper Nano Banana for the rest, at most 6 image calls, one remake
// in all (only for a shot that failed the check), and a photo that is already on white becomes the marketplace shot in
// code, free. A failed image call never fails the job: that shot becomes a clean cut-out (or a framed copy) of their
// own photo on their brand colour. The flyer and posts are typeset by our code (src/kitdesign.ts) on those pictures,
// never text-only unless there is no usable photo at all. Prices and claims on the artwork come only from the order
// form or an Instagram caption we cite in the delivery; the rest is dropped or becomes [price]. Every design is
// measured by the page itself (cut-off, overlap) and reviewed by a vision model; a flagged design is re-set up to twice
// (shorter words, then the safest layout), and a size that still fails is left out rather than shipped.
import { Job } from '../job.ts';
import { DRY, MODELS } from '../config.ts';
import { HOSTS, llm, parseJson, type Msg } from '../tools.ts';
import { AISA } from '../sellers.ts';
import { SpendRefused } from '../x402.ts';
import { dataUri, editImage, ffmpeg, IMAGE_USD } from '../media.ts';
import { imageToPng, renderPages } from '../browser.ts';
import { zip } from '../zip.ts';
import { MAIL_BUDGET_USD, MAIL_HOST } from '../mail.ts';
import { headsUp, withBrandKit, type BrandKit } from '../brandkit.ts';
import { readUpload } from '../uploads.ts';
import { brandCandidates } from '../site/color.ts';
import { e164, parseMenu, prettyPhone, waLink } from '../site/facts.ts';
import { alertOwner, reviewLine, roundsFor, severe } from '../qa.ts';
import { money } from '../flyer.ts';
import QRCode from 'qrcode';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BusinessDetails } from '../details.ts';
import { ANALYST, CHECKER, DEFAULT_SLOTS, QUALITY, QUESTIONS, cleanFp, cleanSlots, onWhite, pin, see, slotKey, unusable, verdict, type Answers, type Fingerprint, type Slots } from './product-photos.ts';
import { KIT_SIZES, kitHtml, layoutNotes, layoutsFor, safeLayout, styleFor, type KitDesign, type KitLayout, type KitNote, type KitPhoto, type KitSize, type KitStyle } from '../kitdesign.ts';
import * as fx from './content-kit.fixtures.ts';

const PRO = 'google/nano-banana-pro', CHEAP = 'google/nano-banana';
const MAX_IMAGE_CALLS = 6;
const TARGET_USD = 0.75;

type Pics = { hero?: KitPhoto; square?: KitPhoto; tall?: KitPhoto; cut?: KitPhoto; extra?: KitPhoto; more?: KitPhoto };
type Own = { n: number; src: Buffer; small: Buffer; w: number; h: number; fp?: Fingerprint; why?: string; white?: boolean };
type ShotKind = 'white' | 'jiji' | 'feed' | 'square' | 'story';
type Shot = {
  kind: ShotKind; own: Own; model?: string; free?: boolean; tries: number; ok?: boolean; out?: Buffer; fallback?: string;
  fails: string[]; notes: string[]; error?: boolean; from?: Shot;
};
const SHOT: Record<ShotKind, { w: number; h: number; gen: string; title: string; where: string; file: string }> = {
  white: { w: 1500, h: 1500, gen: '1024x1024', title: 'Marketplace main photo', where: 'Jumia (and Konga): the main photo, pure white, product centred', file: 'jumia-white-1500.jpg' },
  jiji: { w: 1200, h: 900, gen: '1024x1024', title: 'Marketplace photo, 4:3', where: 'Jiji: the first photo of your ad, pure white', file: 'jiji-white-1200x900.jpg' },
  feed: { w: 1080, h: 1350, gen: '1024x1792', title: 'Lifestyle, tall', where: 'Instagram and Facebook feed (4:5)', file: 'lifestyle-feed-1080x1350.jpg' },
  square: { w: 1080, h: 1080, gen: '1024x1024', title: 'Lifestyle, square', where: 'WhatsApp catalogue, Instagram grid, Facebook', file: 'lifestyle-square-1080.jpg' },
  story: { w: 1080, h: 1920, gen: '1024x1792', title: 'Lifestyle, vertical', where: 'WhatsApp Status, Stories, TikTok (calm space at the top for text)', file: 'lifestyle-story-1080x1920.jpg' },
};
const FRAME: Record<ShotKind, string> = {
  white: 'Square frame. The whole product in the centre, filling about three quarters of the frame height, nothing cut off.',
  jiji: 'Square frame. The whole product in the centre, filling about two thirds of the frame, nothing cut off.',
  feed: 'Tall frame. The whole product in the middle of the frame; keep the top and bottom sixth free of anything important, since the picture will be trimmed to 4:5.',
  square: 'Square frame. The product in the centre, filling about 60% of the frame, the whole product visible.',
  story: 'Tall 9:16 frame. The whole product in the lower half of the frame; the top third is calm, empty backdrop with room for text.',
};

// ---------- small image helpers (ffmpeg, one thread each: several jobs can encode at once)

const T1 = ['-threads', '1'];
const jpg1 = (buf: Buffer, vf: string, q: number) => ffmpeg({ in: buf }, (f, o) => ['-i', f.in, '-vf', `${vf},format=yuvj420p`, '-q:v', String(q), '-frames:v', '1', ...T1, o], 'jpg');
// The bundled ffmpeg (4.1) can't read every picture a website serves (some WebP files): Chromium redraws it as a PNG
const jpg = (buf: Buffer, vf: string, q = 3) => jpg1(buf, vf, q).catch(async (e) => jpg1(await imageToPng(buf).catch(() => { throw e; }), vf, q));
export const shrink = (buf: Buffer, max: number, q = 4) => jpg(buf, `scale=w='min(${max},iw)':h='min(${max},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos`, q);
const coverTo = (buf: Buffer, w: number, h: number) => jpg(buf, `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},setsar=1`, 2);
const rgba = (buf: Buffer, w: number, h: number) => ffmpeg({ in: buf }, (f, o) => ['-i', f.in, '-vf', `scale=${w}:${h}:flags=area,format=rgba`, '-f', 'rawvideo', '-frames:v', '1', ...T1, o], 'raw');

/** Width and height from a PNG or JPEG header. */
export function sizeOf(b: Buffer): [number, number] {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b[0] === 0xff && b[1] === 0xd8) for (let i = 2; i < b.length - 9;) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2); }
  return [1080, 1080];
}
const dist = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / 441.67;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] ?? 255; };

/** The photo's background, measured on its outer ring: plain (one colour) and/or near-white. */
export async function backdrop(buf: Buffer): Promise<{ plain: boolean; white: boolean; bg: number[] }> {
  const N = 120, px = await rgba(buf, N, N), e = 4, ring: number[][] = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (x < e || y < e || x >= N - e || y >= N - e) { const i = (y * N + x) * 4; ring.push([px[i], px[i + 1], px[i + 2]]); }
  const bg = [0, 1, 2].map((c) => median(ring.map((p) => p[c])));
  const near = ring.filter((p) => dist(p, bg) < 0.06).length / ring.length;
  return { plain: near >= 0.92, white: near >= 0.92 && Math.min(...bg) >= 222 && Math.max(...bg) - Math.min(...bg) <= 16, bg };
}

/**
 * A clean cut-out of a product on a plain background, in code: the background is flood-filled from the edges (so a
 * white label inside the product stays), its edge is feathered, and a soft contact shadow is kept as a real shadow
 * (transparent dark) so it works on any colour. `ok` only when the result is clean enough to stand on colour.
 */
export async function cutout(buf: Buffer): Promise<{ png: Buffer; w: number; h: number; ok: boolean; why?: string } | undefined> {
  const [w0, h0] = sizeOf(buf);
  const k = Math.min(1, 1100 / Math.max(w0, h0)), W = Math.max(2, Math.round((w0 * k) / 2) * 2), H = Math.max(2, Math.round((h0 * k) / 2) * 2);
  const px = await rgba(buf, W, H);
  const at = (i: number) => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
  const ring: number[][] = [];
  for (let x = 0; x < W; x += 2) { ring.push(at(x), at((H - 1) * W + x)); }
  for (let y = 0; y < H; y += 2) { ring.push(at(y * W), at(y * W + W - 1)); }
  const bg = [0, 1, 2].map((c) => median(ring.map((p) => p[c])));
  if (ring.filter((p) => dist(p, bg) < 0.07).length / ring.length < 0.9) return undefined; // not a plain background
  const bgL = (bg[0] + bg[1] + bg[2]) / 3;
  const TOL = 0.085, SOFT = 0.2;
  const state = new Uint8Array(W * H); // 0 unknown, 1 background, 2 shadow
  const alpha = new Uint8Array(W * H).fill(255);
  const stack: number[] = [];
  const isBg = (i: number) => dist(at(i), bg) < TOL;
  // a shadow pixel: neutral, a little darker than the ground, reached from the ground
  const isShadow = (i: number) => { const p = at(i), l = (p[0] + p[1] + p[2]) / 3; return Math.max(...p) - Math.min(...p) <= 14 && l < bgL && l > bgL - 70; };
  const push = (i: number, s: number) => { if (!state[i]) { state[i] = s; stack.push(i); } };
  for (let x = 0; x < W; x++) { if (isBg(x)) push(x, 1); const b = (H - 1) * W + x; if (isBg(b)) push(b, 1); }
  for (let y = 0; y < H; y++) { const l = y * W, r = y * W + W - 1; if (isBg(l)) push(l, 1); if (isBg(r)) push(r, 1); }
  while (stack.length) {
    const i = stack.pop()!, x = i % W, y = (i - x) / W;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
      if (j < 0 || state[j]) continue;
      if (isBg(j)) push(j, 1);
      else if (state[i] && isShadow(j) && y > H * 0.35) push(j, 2); // shadows fall below the middle
    }
  }
  const out = Buffer.from(px);
  let product = 0, x0 = W, y0 = H, x1 = 0, y1 = 0, edge = 0, soft = 0;
  for (let i = 0; i < W * H; i++) {
    const p = at(i);
    if (state[i] === 1) { alpha[i] = 0; continue; }
    if (state[i] === 2) { const l = (p[0] + p[1] + p[2]) / 3; alpha[i] = Math.min(150, Math.round((bgL - l) * 3)); out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 20; continue; }
    product++;
    const x = i % W, y = (i - x) / W;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    const nb = [x > 0 ? i - 1 : i, x < W - 1 ? i + 1 : i, y > 0 ? i - W : i, y < H - 1 ? i + W : i];
    if (nb.some((j) => state[j] === 1)) { edge++; const d = dist(p, bg); if (d < SOFT) { alpha[i] = Math.round(255 * Math.max(0, (d - TOL) / (SOFT - TOL))); soft++; } }
  }
  for (let i = 0; i < W * H; i++) out[i * 4 + 3] = alpha[i];
  const total = W * H;
  const touches = x0 <= 1 || y0 <= 1 || x1 >= W - 2 || y1 >= H - 2;
  const fill = product / Math.max(1, (x1 - x0 + 1) * (y1 - y0 + 1));
  const framed = x1 - x0 > W * 0.88 && y1 - y0 > H * 0.88; // a plain border round a full photo is not a backdrop
  const why = touches ? 'the product touches the edge of the photo' : framed ? 'the photo has a border, not a plain backdrop' : product < total * 0.04 ? 'the product is too small' : product > total * 0.92 ? 'no clear background' : fill < 0.22 ? 'the outline is too broken' : edge && soft / edge > 0.7 ? 'the product blends into its background' : undefined;
  // crop to the product and its shadow, with a little air
  let cx0 = W, cy0 = H, cx1 = 0, cy1 = 0;
  for (let i = 0; i < W * H; i++) if (alpha[i] > 8) { const x = i % W, y = (i - x) / W; if (x < cx0) cx0 = x; if (x > cx1) cx1 = x; if (y < cy0) cy0 = y; if (y > cy1) cy1 = y; }
  if (cx1 <= cx0 || cy1 <= cy0) return undefined;
  const m = Math.round(Math.max(W, H) * 0.02);
  const cx = Math.max(0, cx0 - m), cy = Math.max(0, cy0 - m), cw = Math.min(W, cx1 + m + 1) - cx, ch = Math.min(H, cy1 + m + 1) - cy;
  const png = await ffmpeg({ 'in.raw': out }, (f, o) => ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-i', f['in.raw'], '-vf', `crop=${cw}:${ch}:${cx}:${cy}`, '-frames:v', '1', ...T1, o], 'png');
  return { png, w: cw, h: ch, ok: !why, why };
}

/** The fallback for a shot whose image call failed: their own photo on their brand colour, a clean cut-out when it
 *  stands on a plain background, else the photo itself framed with an even margin. Code only, no AI. */
async function onColour(own: Own, kind: ShotKind, colour: string): Promise<{ buf: Buffer; how: string }> {
  const { w, h } = SHOT[kind];
  const white = kind === 'white' || kind === 'jiji';
  if (white && own.white) return { buf: await whiteShot(own.src, kind), how: 'your own photo, background cleaned to pure white and re-centred' };
  const c = colour.replace('#', '');
  const cut = await cutout(own.src).catch(() => undefined);
  const ground = white ? 'ffffff' : c;
  if (cut?.ok) {
    const buf = await ffmpeg({ 'p.png': cut.png }, (f, o) => ['-f', 'lavfi', '-i', `color=c=0x${ground}:s=${w}x${h}`, '-i', f['p.png'], '-filter_complex', `[1:v]scale=w='min(${Math.round(w * 0.78)},iw*2)':h='min(${Math.round(h * 0.72)},ih*2)':force_original_aspect_ratio=decrease:flags=lanczos[p];[0:v][p]overlay=(W-w)/2:(H-h)/2+${Math.round(h * 0.03)}:format=auto,format=yuvj420p`, '-q:v', '2', '-frames:v', '1', ...T1, o], 'jpg');
    return { buf, how: `a clean cut-out of your own photo on ${white ? 'white' : 'your brand colour'}` };
  }
  if (white) throw new Error('no white version without the AI edit: the photo is not on a plain background');
  const m = Math.round(Math.min(w, h) * 0.08);
  const buf = await ffmpeg({ in: own.src }, (f, o) => ['-f', 'lavfi', '-i', `color=c=0x${c}:s=${w}x${h}`, '-i', f.in, '-filter_complex', `[1:v]scale=${w - 2 * m}:${h - 2 * m}:force_original_aspect_ratio=decrease:flags=lanczos[p];[0:v][p]overlay=(W-w)/2:(H-h)/2,format=yuvj420p`, '-q:v', '2', '-frames:v', '1', ...T1, o], 'jpg');
  return { buf, how: 'your own photo, framed on your brand colour' };
}

/** A white-background picture finished to the marketplace size: Jumia square, or Jiji 4:3 (the square padded wide). */
async function whiteShot(img: Buffer, kind: ShotKind): Promise<Buffer> {
  if (kind === 'white') return (await onWhite(img, 1500)).buf;
  const sq = (await onWhite(img, 900)).buf;
  return ffmpeg({ in: sq }, (f, o) => ['-i', f.in, '-vf', 'pad=1200:900:150:0:color=white,format=yuvj420p', '-q:v', '2', '-frames:v', '1', ...T1, o], 'jpg');
}

// ---------- copy: sources, the writer, and the claim rules

type Source = { id: string; text: string; price?: string; label: string };
type PostCopy = { headline: string; short: string; sub?: string; eyebrow?: string; label?: string; price?: string };
type Day = { day: string; post: number; instagram: string; status: string; tiktok: string };
export type KitCopy = { tip?: string; flyer: PostCopy; posts: PostCopy[]; days: Day[] };

const PRICE_RE = /(?:₦|\bN(?=\d)|#(?=\d)|NGN\s?)\s?\d[\d,.]*\s?k?\b|\b\d{1,3}(?:,\d{3})+(?:\s?(?:naira|NGN))?\b|\b\d+(?:\.\d+)?k\b/gi;
const CLAIMS = /(?<![\w])(free (delivery|shipping)|nationwide|same[- ]day|next[- ]day|24\/7|best|cheapest|lowest|no\.? ?1|number one|guarantee[ds]?|certified|award[- ]?winning|awards?|original|authentic|genuine|100%|organic|discount|\d+% off|on sale|sale|promo|limited|only \d+ left|while stocks? last|trusted by|bestsell\w*|best[- ]sell\w*|top[- ]rated|customer favourite|fan favourite|most popular|everyone'?s favourite|long[- ]lasting|lasts? all day|clinically|proven|award)(?![\w])/gi;
const digits = (s: string) => s.replace(/[^\d]/g, '');
/** Every number in `text` appears in the sources (a phone number, a menu price, a size on the label). */
function numbersOk(text: string, allowed: Set<string>): boolean {
  // a phone number is read whole ("0809 555 0177", "+234 809 555 0177"), matched on its last 9 digits
  const phones = [...allowed].filter((a) => a.length >= 9).map((a) => a.slice(-9));
  return (text.match(/\+?\d[\d ,.-]*\d|\d/g) ?? []).every((n) => {
    const d = digits(n);
    if (!d || d.length <= 1 || allowed.has(d)) return true;
    if (d.length >= 9 && phones.includes(d.slice(-9))) return true;
    return n.split(/\s+/).every((part) => { const p = digits(part); return !p || p.length <= 1 || allowed.has(p); }); // "2 trays 25,000"
  });
}
/** Every claim word in `text` (best, original, free delivery…) is also in the owner's own words. */
const claimOk = (text: string, sourceText: string) => (text.match(CLAIMS) ?? []).every((m) => sourceText.toLowerCase().includes(m.toLowerCase()));
const cap = (s: unknown, n: number) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') : t; };
const words = (s: string, n: number) => s.split(/\s+/).slice(0, n).join(' ');
/** The first few words of a phrase as a headline, never ending on "and", "with", a comma or the like. */
const cleanHead = (t: string, n: number, max: number) => {
  const ws = cap(t.split(/[.;:!?(]/)[0], max).split(/\s+/).slice(0, n);
  while (ws.length > 1 && /^(and|&|with|of|for|the|a|an|to|in|or|from|plus)$/i.test(ws[ws.length - 1].replace(/[,–-]$/, ''))) ws.pop();
  return ws.join(' ').replace(/[,–-]+$/, '');
};

/** A believable placeholder number ("0800 000 0000", "08012345678") is not a way to reach anyone. */
const realNumber = (raw?: string) => { const n = e164(raw); if (!n) return false; const local = n.slice(-10); return !/^(\d)\1{6,}/.test(local.slice(3)) && !/^(8|7|9)0{9}$/.test(local) && !/1234567/.test(local); };

// ---------- the service

export const contentKit = {
  id: 'content-kit',
  name: 'Content Kit',
  priceUsd: 1,
  policy: { budgetUsd: 1 + MAIL_BUDGET_USD, allowHosts: [HOSTS.blockrun, AISA, ...(MAIL_HOST ? [MAIL_HOST] : [])] },

  async run(brief: string, opts: { orderId?: string; details?: BusinessDetails } = {}): Promise<Job> {
    const job = new Job(this.id, brief, this.policy, opts.orderId);
    try {
      if (!opts.details) throw new Error('This service needs the order form.');
      const { d: filled, text: pageText, notes: brandNotes, kit } = await withBrandKit(job, opts.details, { photos: 3 });
      const d = filled!;
      const revision = brief.match(/Revision requested by the customer:\s*([\s\S]+)$/)?.[1]?.trim();
      const style: KitStyle = styleFor(d.kind);
      const checkers = new Set<string>();
      const notes: string[] = []; // for the customer, plain words

      // 1. Their photos and what is in them
      const raw = (d.photos ?? []).slice(0, 3).map((id) => readUpload(id)).filter(Boolean) as Buffer[];
      const owns: Own[] = [];
      for (const [i, b] of raw.entries()) {
        try {
          const src = await shrink(b, 2048, 2), small = await shrink(b, 768, 4);
          const [w, h] = sizeOf(src);
          owns.push({ n: i + 1, src, small, w, h, white: (await backdrop(src)).white });
        } catch (e: any) { job.log('analyst', 'skip', `photo ${i + 1} unreadable (${msg(e)})`); }
      }
      const hint = `${d.kind} ${d.offer} ${d.product ?? ''}`;
      const owner = [d.product && `The owner says the photos show: ${d.product}.`, d.notes && `Owner's notes: ${d.notes}`].filter(Boolean).join('\n');
      await Promise.all(owns.map(async (p) => {
        job.log('analyst', 'look', `photo ${p.n}: what it is, every word on the label, colours, shape`);
        try {
          const out = await see(job, 'analyst', [
            { role: 'system', content: ANALYST },
            { role: 'user', content: [{ type: 'text', text: `Photo ${p.n} of ${owns.length}.${owner ? `\n${owner}\n(This may help you read the label, but describe only what you can see.)` : ''}` }, { type: 'image_url', image_url: { url: dataUri(await shrink(p.src, 1280, 3), 'image/jpeg') } }] },
          ], `fingerprint the product in photo ${p.n}`, 700, checkers, () => JSON.stringify(fx.fingerprint(p.n - 1, hint)));
          p.fp = cleanFp(parseJson(out, {}));
          p.why = p.fp ? unusable(p.fp) : 'we could not make out the product in it';
        } catch (e: any) {
          if (e instanceof SpendRefused) throw e;
          p.why = `we could not study it (${msg(e)})`;
        }
        if (p.why) job.log('analyst', 'set aside', `photo ${p.n}: ${p.why}`);
      }));
      const usable = owns.filter((p) => p.fp && !p.why);
      const colour = d.colour ?? (await brandCandidates(owns.map((p) => ({ buf: p.small }))).catch(() => [] as string[]))[0] ?? '#C8321F';

      // 2. The shots: 2 marketplace white + 3 lifestyle, from one plan, at most 6 image calls
      const shots: Shot[] = [];
      if (usable.length) {
        const [p1, p2] = [usable[0], usable[1]];
        const free1 = !!p1.white;
        shots.push({ kind: 'white', own: p1, model: free1 ? undefined : PRO, free: free1, tries: 0, fails: [], notes: [] });
        shots.push({ kind: 'feed', own: p1, model: PRO, tries: 0, fails: [], notes: [] }); // the hero: the flyer and post 1 stand on it
        shots.push({ kind: 'square', own: p2 ?? p1, model: free1 ? PRO : CHEAP, tries: 0, fails: [], notes: [] }); // a photo already on white frees the second Pro call
        shots.push({ kind: 'story', own: usable[2] ?? p1, model: CHEAP, tries: 0, fails: [], notes: [] });
        shots.splice(1, 0, { kind: 'jiji', own: p1, free: true, tries: 0, fails: [], notes: [] }); // the Jumia shot re-framed 4:3, in code
      }
      let slots: Slots = DEFAULT_SLOTS.other;
      if (usable.length) {
        const main = usable[0].fp!;
        const base = DEFAULT_SLOTS[slotKey(main.category, d.kind)];
        slots = base;
        try {
          slots = cleanSlots(parseJson(await llm(job, 'illustrator', [
            { role: 'system', content: 'You are a product photo stylist for small businesses in Nigeria. Pick where to photograph the product for real-life lifestyle shots. Keep every answer a short phrase (at most 8 words). Choose real, everyday Nigerian settings that suit the product and its buyers: party tables, Lagos kitchens, living rooms and balconies, market stalls, ankara, adire and aso-oke fabric, calabash, raffia, clay pots, rattan, palm fronds. No western stock-photo clichés. Never anything with writing on it, no other products or brands, no people, hands or animals, nothing that could be mistaken for the product. Reply JSON only: {"surface": what the product stands on, "backdrop": the wall behind it, "setting": a real place where it is used, starting with "on" or "in", "setting2": a second, different place, starting with "on" or "in", "setting3": a third, starting with "on" or "in", "surface2": a surface for a flat lay, "props": [up to 3 small props]}' },
            { role: 'user', content: `Product: ${main.product}\nBusiness: ${d.kind}, sells ${d.offer}${owner ? `\n${owner}` : ''}${revision ? `\nRevision request (scene only): ${revision.slice(0, 300)}` : ''}` },
          ], 'pick settings and props that suit the product', { model: MODELS.fast, maxTokens: 260, json: true, maxUsd: 0.02, dry: () => JSON.stringify(fx.slots(d.kind)) }), {}), base);
        } catch (e: any) { if (e instanceof SpendRefused) throw e; job.log('illustrator', 'skip', `stylist unavailable (${msg(e)}); using our standard settings`); }
        job.log('illustrator', 'plan', `5 shots: ${shots.map((s) => `${SHOT[s.kind].title.toLowerCase()} (${s.kind === 'jiji' ? 'the Jumia shot re-framed in code' : s.free ? 'made in code from their photo' : s.model === PRO ? 'Nano Banana Pro' : 'Nano Banana'})`).join(', ')}`);
      }

      let calls = 0, stopped = '';
      const sceneFor = (s: Shot): { text: string; check: string } => {
        const props = slots.props.slice(0, 2).join(' and ');
        if (s.kind === 'white' || s.kind === 'jiji') return { text: 'Replace the background with seamless, pure white (#FFFFFF): no texture, gradient or horizon line. A soft, natural contact shadow directly under the product. Nothing else in the frame: no props, no surface, no reflections.', check: 'a plain, pure white background with nothing else in the frame' };
        if (s.kind === 'feed') return { text: `Real-life scene: the product ${slots.setting}. Natural daylight; the background softly out of focus so the product stands out sharp.`, check: `the product ${slots.setting}` };
        if (s.kind === 'square') return { text: `Close, styled scene: the product on ${slots.surface}${props ? `, with ${props} nearby, not touching it` : ''}, in front of a ${slots.backdrop}. Soft daylight, shallow depth of field.`, check: `the product on ${slots.surface}` };
        return { text: `Real-life scene: the product ${slots.setting2}. Warm natural light, the background softly out of focus, the upper part of the picture calm and plain.`, check: `the product ${slots.setting2}` };
      };
      const attempt = async (s: Shot, again: boolean) => {
        if (s.free) {
          try { s.out = await whiteShot(s.own.src, s.kind); s.ok = true; job.log('illustrator', 'finish', `${SHOT[s.kind].title}: their photo is already on white, so it is cleaned and re-centred in code`); }
          catch (e: any) { s.ok = false; s.fails = [`could not be finished (${msg(e)})`]; }
          return;
        }
        if (stopped || calls >= MAX_IMAGE_CALLS) { s.ok = false; s.error = true; s.fails = s.fails.length ? s.fails : [stopped || 'no image calls left']; return; }
        calls++; s.tries++;
        const strict = again && s.fails.length > 0 && !s.error;
        const sc = sceneFor(s), fp = s.own.fp!;
        const prompt = [
          pin(fp),
          strict ? `IMPORTANT: an earlier try changed the product (${s.fails.join('; ')}). Treat the product as a fixed cut-out from the photo: keep every part of it exactly as photographed, including every letter of the label, and change only what is around it.` : '',
          `Scene: ${sc.text}${strict ? ' Keep the scene simple, with nothing touching or overlapping the product.' : ''}`,
          revision && s.kind !== 'white' && s.kind !== 'jiji' ? `The owner asked for changes (apply them to the scene only; never to the product, and never add text): ${revision.slice(0, 300)}` : '',
          `Framing: ${FRAME[s.kind]}`, QUALITY,
        ].filter(Boolean).join('\n\n');
        job.log('illustrator', again ? 'redo' : 'design', `${SHOT[s.kind].title.toLowerCase()} from photo ${s.own.n}${strict ? `, stricter: ${s.fails.join('; ')}` : ''}`);
        try {
          const made = await editImage(job, 'illustrator', { prompt, images: [s.own.src], model: s.model, size: SHOT[s.kind].gen, reason: `${again ? 'remake' : 'make'} the ${SHOT[s.kind].title.toLowerCase()}` });
          const white = s.kind === 'white' || s.kind === 'jiji';
          const fin = white ? await whiteShot(made.buf, s.kind) : await coverTo(made.buf, SHOT[s.kind].w, SHOT[s.kind].h);
          const whiteOk = white ? DRY || (await backdrop(made.buf)).white : true;
          const words = fp.text.filter((t) => !/unreadable/i.test(t)).map((t) => `"${t}"`).join(', ');
          job.log('auditor', 'check', `${SHOT[s.kind].title.toLowerCase()} beside photo ${s.own.n}: same product, label, colours, shape`);
          // the picture is paid for: if the check itself can't run (a dropped connection, a payment the seller turned
          // down), it runs once more before the picture is given up
          const checkOnce = async () => see(job, 'auditor', [
            { role: 'system', content: CHECKER },
            { role: 'user', content: [
              { type: 'text', text: `The product: ${fp.product}.${words ? ` Its label text, as read from image 1: ${words}. Compare the pictures, not this list.` : ''}\nThe plan for image 2: ${sc.check}.` },
              { type: 'text', text: "Image 1, the owner's photo:" }, { type: 'image_url', image_url: { url: dataUri(s.own.small, 'image/jpeg') } },
              { type: 'text', text: 'Image 2, the new picture:' }, { type: 'image_url', image_url: { url: dataUri(await shrink(fin, 768, 4), 'image/jpeg') } },
            ] },
          ], `check the ${SHOT[s.kind].title.toLowerCase()} against the owner's photo`, 300, checkers, () => JSON.stringify(fx.check(s.kind, s.tries, hint)));
          let said: string;
          try { said = await checkOnce(); }
          catch (e: any) {
            if (e instanceof SpendRefused) throw e;
            job.log('auditor', 'retry', `${SHOT[s.kind].title.toLowerCase()}: the check did not run (${msg(e)}); checking again`);
            await new Promise((r) => setTimeout(r, DRY ? 0 : 5000));
            said = await checkOnce();
          }
          const ans = parseJson<Partial<Answers>>(said, {});
          const unchecked = QUESTIONS.some((k) => !ans[k]);
          const r = unchecked ? { fails: ['the check could not be completed'], notes: [] } : verdict(ans, white, whiteOk);
          s.error = unchecked; s.fails = r.fails; s.notes = r.notes; s.ok = !r.fails.length;
          if (s.ok) s.out = fin;
          job.log('auditor', s.ok ? 'pass' : 'fail', `${SHOT[s.kind].title.toLowerCase()}: ${s.ok ? r.notes.join('; ') || 'matches the original' : `${r.fails.join('; ')}${ans.notes ? ` (${ans.notes})` : ''}`}`);
        } catch (e: any) {
          if (e instanceof SpendRefused) stopped = "the job's spending limit was reached";
          s.ok = false; s.error = true; s.fails = [`the picture could not be made (${msg(e)})`];
          job.log('illustrator', 'skip', `${SHOT[s.kind].title.toLowerCase()}: ${s.fails[0]}`);
        }
      };
      // the free shots wait for the Jumia shot they may re-frame; the paid ones run together
      await Promise.all(shots.filter((s) => s.kind !== 'jiji').map((s) => attempt(s, false)));
      // one remake in all, for the most important shot that failed the check (never for one that passed)
      const redo = shots.filter((s) => !s.ok && !s.free && s.tries === 1 && !s.error).sort((a, b) => order(a) - order(b))[0]
        ?? shots.filter((s) => !s.ok && !s.free && s.tries === 1 && s.error && !stopped).sort((a, b) => order(a) - order(b))[0];
      if (redo && calls < MAX_IMAGE_CALLS) { if (redo.model === PRO) redo.model = CHEAP; /* a remake is always Nano Banana: Pro is $0.18 a call */ await attempt(redo, true); }
      // anything still without a picture: their own photo on their colour, never a failed job
      for (const s of shots.filter((x) => !x.ok && x.kind !== 'jiji')) {
        try { const f = await onColour(s.own, s.kind, colour); s.out = f.buf; s.fallback = f.how; job.log('illustrator', 'fallback', `${SHOT[s.kind].title}: ${f.how}`); }
        catch (e: any) { job.log('illustrator', 'skip', `${SHOT[s.kind].title}: left out (${msg(e)})`); }
      }
      // Jiji's 4:3 is the Jumia shot (or its fallback) re-framed: same product, no second paid call
      const jumia = shots.find((s) => s.kind === 'white'), jiji = shots.find((s) => s.kind === 'jiji');
      if (jiji && jumia?.out) {
        try { jiji.out = await ffmpeg({ in: jumia.out }, (f, o) => ['-i', f.in, '-vf', 'scale=900:900:flags=lanczos,pad=1200:900:150:0:color=white,format=yuvj420p', '-q:v', '2', '-frames:v', '1', ...T1, o], 'jpg'); jiji.ok = !jumia.fallback; jiji.fallback = jumia.fallback; jiji.free = true; }
        catch (e: any) { job.log('illustrator', 'skip', `Jiji size (${msg(e)})`); }
      }
      const done = shots.filter((s) => s.out);

      // 3. The pictures the designs stand on: a passed lifestyle shot, else their own photo; the cut-out from a white one
      const pics: Pics = {};
      const asPic = async (buf: Buffer, max = 1600, focus = 0.5, what?: string): Promise<KitPhoto> => { const b = await shrink(buf, max, 3); const [w, h] = sizeOf(b); return { uri: dataUri(b, 'image/jpeg'), w, h, cut: false, focus, what }; };
      const whatOf = (o?: Own) => o?.fp?.product;
      const shotOf = (k: ShotKind) => shots.find((s) => s.kind === k && s.ok && s.out && !s.fallback);
      if (usable.length) {
        const own1 = usable[0];
        pics.hero = shotOf('feed') ? await asPic(shotOf('feed')!.out!, 1600, 0.5, whatOf(shotOf('feed')!.own)) : await asPic(own1.src, 1600, 0.5, whatOf(own1));
        pics.square = shotOf('square') ? await asPic(shotOf('square')!.out!, 1600, 0.5, whatOf(shotOf('square')!.own)) : usable[1] ? await asPic(usable[1].src, 1600, 0.5, whatOf(usable[1])) : undefined;
        pics.tall = shotOf('story') ? await asPic(shotOf('story')!.out!, 1600, 0.68, whatOf(shotOf('story')!.own)) : usable[2] ? await asPic(usable[2].src, 1600, 0.5, whatOf(usable[2])) : undefined;
        const whiteSrc = shotOf('white')?.out ?? shots.find((s) => s.kind === 'white' && s.out)?.out ?? (own1.white ? own1.src : undefined);
        const cut = whiteSrc ? await cutout(whiteSrc).catch(() => undefined) : undefined;
        if (cut?.ok) pics.cut = { uri: dataUri(cut.png, 'image/png'), w: cut.w, h: cut.h, cut: true, what: whatOf(own1) };
        else if (cut) job.log('illustrator', 'cut-out', `not clean enough to stand on colour (${cut.why}); the posts use the photos instead`);
        pics.extra = usable[1] ? await asPic(usable[1].src, 1600, 0.5, whatOf(usable[1])) : undefined;
        pics.more = usable[2] ? await asPic(usable[2].src, 1600, 0.5, whatOf(usable[2])) : undefined;
      } else {
        notes.push(owns.length
          ? `None of your photos could be used (${owns.map((p) => `photo ${p.n}: ${p.why}`).join('; ')}), so there are no product shots, and the flyer and posts are set in type on your brand colour. Send 1 to 3 sharp photos of the whole product, in daylight, in a revision and we make the shots and put them on every design.`
          : 'We had no photo of your product (none uploaded, and none we could use from your Instagram or website), so there are no product shots, and the flyer and posts are set in type on your brand colour. Send 1 to 3 clear photos of the product in a revision and we make the shots and put them on every design.');
      }

      // 4. The words: sources first, then one writer call, then the claim rules
      const sources: Source[] = [];
      if (d.price) sources.push({ id: 'F1', text: `Price on the order form: ${d.price}`, price: d.price, label: 'your order form' });
      if (d.promote) sources.push({ id: 'F2', text: `What to promote (order form): ${d.promote}`, label: 'your order form' });
      const menu = parseMenu(d.menu).slice(0, 24);
      menu.forEach((m, i) => sources.push({ id: `M${i + 1}`, text: `Price list (order form): ${m.name}${m.price ? ` – ${m.price}` : ''}`, price: m.price, label: 'your price list' }));
      const caps = (kit?.captions ?? []).slice(0, 8);
      caps.forEach((c, i) => { const p = c.match(PRICE_RE)?.[0]; sources.push({ id: `C${i + 1}`, text: `Instagram caption: "${c.replace(/\s+/g, ' ').slice(0, 220)}"`, price: p, label: `your Instagram caption "${cap(c, 90)}${c.length > 90 ? '…' : ''}"` }); });
      const sourceText = [d.name, d.offer, d.product, d.promote, d.price, d.menu, d.notes, d.area, d.city, kit?.bio, ...caps].filter(Boolean).join('\n');
      const allowed = new Set<string>([...(sourceText.match(/\d[\d,.]*/g) ?? []).map(digits), ...[d.whatsapp, d.phone].filter(Boolean).map((x) => digits(x!))]);
      for (const p of usable) for (const t of p.fp!.text) for (const n of t.match(/\d[\d,.]*/g) ?? []) allowed.add(digits(n));

      const cta = ctaFor(d);
      const location = [d.area, d.city].filter(Boolean).join(', ');
      const product = cap(d.product || usable[0]?.fp?.product.replace(/^(a|an|the)\s+/i, '') || d.offer, 60);
      const postShows = postPhotos(pics).map((p) => p?.what);
      const SYS = `You write the words for a small business's content kit: a flyer, 4 designed posts and 7 days of captions. The business: ${d.name}, ${d.kind}, sells ${d.offer}${location ? `, in ${location}` : ''}. Voice: ${d.tone || 'warm, direct, plain English a Nigerian customer would use'}. Rules:
- Use ONLY facts in the sources. Never invent prices, discounts, delivery promises, opening hours, awards, reviews, "best"/"No. 1"-type claims or numbers. A caption that needs a price the sources don't give writes [price].
- On the designs, a price may appear only by its source id (F1, M1…, C1…) in "price"; never write a price into a headline.
- Headlines are hooks for a phone screen: 2–6 plain words, no hashtags, no emoji, no question marks unless it's a real question. "short" is the same idea in 1–3 words.
- Each post stands on its own photo (listed after the sources). Its headline, label and price are about what THAT photo shows: never name a dish, product or brand the photo does not show, and give a price only from the source for that same item (else "").
- Each of the 4 posts takes a different angle: the product itself, the offer or price, how to order, and why people come back (only from the sources; else the product in use).
- Captions: instagram = hook as the first line, 2–4 short lines, the call to action (${cta.label}${cta.value ? ` ${cta.value}` : ''}), then 5–8 hashtags; status = under 40 words, like a message to customers, ending with how to order; tiktok = "On screen: …" (under 8 words) then "Caption: …" (under 150 characters) with 3–5 hashtags; it also serves as the Facebook post.
- Days 1, 3, 5 and 6 carry the designed posts 1–4 ("post": its number); the other days use a product photo ("post": 0).
Reply JSON only: {"tip": one sentence on what works for this kind of business on Instagram and WhatsApp (no numbers), "flyer": {"headline":"","short":"","sub": max 70 characters,"eyebrow": max 3 words}, "posts": [4 × {"headline":"","short":"","sub": max 70 characters,"eyebrow": max 3 words,"label": what the product is called, max 22 characters,"price": a source id or ""}], "days": [7 × {"day":"Mon","post":0,"instagram":"","status":"","tiktok":""}]}`;
      const facts = [`Sources:`, ...sources.map((s) => `[${s.id}] ${s.text}`), `[F0] Business: ${d.name}. Sells: ${d.offer}.${d.product ? ` Product: ${d.product}.` : ''}${location ? ` Location: ${location}.` : ''}`, d.notes && `[F3] Owner's notes: ${d.notes}`, pageText && `From their own pages (facts only):\n${pageText.slice(0, 1800)}`, usable[0] && `The product in the photos: ${usable[0].fp!.product}`, postShows.some(Boolean) && `What each post's photo shows:\n${postShows.map((w, i) => `Post ${i + 1}: ${w || 'no photo (type only)'}`).join('\n')}`, revision && `Revision requested: ${revision.slice(0, 400)}`].filter(Boolean).join('\n');
      job.log('writer', 'write', 'the flyer, 4 post hooks and 7 days of captions for Instagram, WhatsApp Status and TikTok/Facebook');
      const rawCopy = parseJson<any>(await llm(job, 'writer', [{ role: 'system', content: SYS }, { role: 'user', content: facts }], 'write the kit\'s words', { model: MODELS.maker, maxTokens: 3200, json: true, maxUsd: 0.09, dry: () => JSON.stringify(fx.copy(d)) }), {});
      const copy = cleanCopy(rawCopy, d, product);

      // claim rules in code: a number or claim the sources don't back comes off the artwork and out of the captions
      const fallbackHead = cleanHead(d.promote || d.offer, 5, 40), fallbackShort = cleanHead(d.promote || d.offer, 2, 20);
      const clean = (t?: string) => !!t && numbersOk(t, allowed) && claimOk(t, sourceText) && !new RegExp(PRICE_RE.source, 'i').test(t);
      const dropped: string[] = [];
      const art = (pc: PostCopy, where: string) => {
        for (const k of ['headline', 'short', 'sub', 'eyebrow', 'label'] as const) {
          const t = pc[k]; if (!t) continue;
          if (!numbersOk(t, allowed) || !claimOk(t, sourceText) || PRICE_RE.test(t)) {
            PRICE_RE.lastIndex = 0;
            dropped.push(`${where} ${k}: "${t}"`);
            (pc as Record<string, string | undefined>)[k] = k === 'headline' ? (clean(pc.short) ? pc.short! : fallbackHead) : k === 'short' ? fallbackShort : undefined;
          }
          PRICE_RE.lastIndex = 0;
        }
      };
      art(copy.flyer, 'flyer');
      copy.posts.forEach((p, i) => art(p, `post ${i + 1}`));
      // line by line, sentence by sentence: an unsourced price becomes [price]; a sentence with any other unsourced
      // number or claim goes; the caption keeps its line breaks
      const fixCaption = (t: string) => t.replace(PRICE_RE, (m) => (numbersOk(m, allowed) ? m : '[price]')).split('\n')
        .map((line) => line.split(/(?<=[.!?])\s+/).filter((sent) => numbersOk(sent.replace(/\[price\]/g, ''), allowed) && claimOk(sent, sourceText)).join(' ').trimEnd())
        .join('\n').replace(/\n{3,}/g, '\n\n').trim();
      for (const day of copy.days) for (const k of ['instagram', 'status', 'tiktok'] as const) { const before = day[k]; day[k] = fixCaption(before); if (day[k] !== before.trim()) dropped.push(`${day.day} ${k}`); }
      // a second family of model reads the lot for anything the rules can't see
      try {
        job.log('auditor', 'audit', `checking the words against the sources with ${MODELS.auditor.split('/')[1]}`);
        const audit = parseJson<{ flags: { where: string; text: string }[] }>(await llm(job, 'auditor', [
          { role: 'system', content: 'You check marketing copy for a small business against its sources. Flag any phrase that states a fact the sources do not support: a price, discount, delivery promise, time, place, award, review, statistic, superlative, or a product detail not in the sources. Placeholders like [price] are fine; general friendly wording is fine. Reply JSON only: {"flags":[{"where": e.g. "post 2 headline" or "Tue instagram", "text": the exact phrase}]} (empty if nothing).' },
          { role: 'user', content: `${facts}\n\nCopy:\n${JSON.stringify({ flyer: copy.flyer, posts: copy.posts, days: copy.days })}` },
        ], 'check the words for invented claims', { model: MODELS.auditor, maxTokens: 500, json: true, maxUsd: 0.03, dry: () => JSON.stringify({ flags: [] }) }), { flags: [] });
        for (const f of (audit.flags ?? []).slice(0, 12)) {
          const t = String(f?.text ?? '').trim(); if (t.length < 3) continue;
          for (const [pc, where] of [[copy.flyer, 'flyer'], ...copy.posts.map((p, i) => [p, `post ${i + 1}`] as const)] as [PostCopy, string][])
            for (const k of ['headline', 'short', 'sub', 'eyebrow', 'label'] as const) if (pc[k]?.includes(t)) { dropped.push(`${where} ${k}: "${pc[k]}"`); (pc as Record<string, string | undefined>)[k] = k === 'headline' ? fallbackHead : k === 'short' ? fallbackShort : undefined; }
          for (const day of copy.days) for (const k of ['instagram', 'status', 'tiktok'] as const) if (day[k].includes(t)) { day[k] = day[k].split('\n').map((line) => line.split(/(?<=[.!?])\s+/).filter((x) => !x.includes(t)).join(' ')).join('\n').replace(/\n{3,}/g, '\n\n').trim(); dropped.push(`${day.day} ${k}`); }
        }
      } catch (e: any) { if (e instanceof SpendRefused) throw e; job.log('auditor', 'skip', `copy audit unavailable (${msg(e)}); the code rules still applied`); }
      if (dropped.length) job.log('auditor', 'claims', `${dropped.length} unsourced line${dropped.length === 1 ? '' : 's'} taken out or replaced`);

      // prices on the artwork: only by source id, and only when the price is really in that source
      const cited = new Map<string, Source>();
      const priceFor = (ref?: string): string | undefined => {
        const s = sources.find((x) => x.id === String(ref ?? '').trim().toUpperCase());
        if (!s?.price || !numbersOk(s.price, new Set(digits(s.text) ? [digits(s.price)] : []))) return undefined;
        if (!digits(s.price) || !digits(s.text).includes(digits(s.price))) return undefined;
        cited.set(s.id, s);
        return s.price;
      };
      const flyerPrice = d.price ? priceFor('F1') : undefined;
      // a price from the price list goes only on a post whose photo shows that item (the writer was told; this checks)
      const STOP = /^(and|with|the|a|an|of|in|on|for|plate|bowl|dish|pcs|served|white|small|big|large)$/i;
      const keyWords = (t: string) => t.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.test(w)).map((w) => w.replace(/s$/, ''));
      postPhotos(pics).forEach((ph, i) => {
        const pc = copy.posts[i]; const src = sources.find((x) => x.id === String(pc.price ?? '').trim().toUpperCase());
        if (!ph?.what || !src || !/^M\d+$/.test(src.id) || menu.length < 2) return;
        const item = keyWords(menu[Number(src.id.slice(1)) - 1]?.name ?? ''), shows = new Set(keyWords(ph.what));
        if (item.length && !item.some((w) => shows.has(w))) { job.log('auditor', 'claims', `post ${i + 1}: the price for ${menu[Number(src.id.slice(1)) - 1].name} taken off, its photo shows ${ph.what}`); pc.price = ''; }
      });

      // 5. The designs
      const wa = realNumber(d.whatsapp) ? waLink(d.whatsapp, `Hi ${d.name}, I saw your flyer`) : undefined;
      const qr = wa ? await QRCode.toString(wa, { type: 'svg', errorCorrectionLevel: 'M', margin: 0, color: { dark: '#141414', light: '#0000' } }).catch(() => undefined) : undefined;
      const logoBuf = d.logo ? readUpload(d.logo) : undefined;
      const logo = logoBuf ? dataUri(await shrink(logoBuf, 400, 3), 'image/jpeg') : undefined;
      const set = planDesigns({ d, style, colour, logo, pics, copy, cta, qr, location, product, priceFor, flyerPrice, items: menu.map((m) => ({ name: m.name, price: m.price })) });
      job.log('illustrator', 'design', `${set.length} designs: the flyer (${set.filter((x) => x.group === 'flyer').map((x) => `${x.d.size} ${x.d.layout}`).join(', ')}) and 4 posts (${[...new Set(set.filter((x) => x.group !== 'flyer').map((x) => x.d.layout))].join(', ')} layouts)`);
      const reviewed = await reviewLoop(job, set, d.name, pics.hero);

      // 6. Files: the overview sheet first, the shots, the designs, the captions, one zip
      const keep = reviewed.filter((x) => x.buf);
      const shotFiles = done.map((s, i) => ({ s, name: `shot-${i + 1}-${s.fallback ? SHOT[s.kind].file.replace(/^(\w+)-/, '$1-own-photo-') : SHOT[s.kind].file}` }));
      let sheet: Buffer | undefined;
      try { sheet = await overviewSheet(d.name, owns, shotFiles.map((x) => ({ buf: x.s.out!, label: SHOT[x.s.kind].title })), keep.filter((x) => x.name.endsWith('.png') && !x.name.includes('a4')).map((x) => ({ buf: x.buf!, label: x.label }))); }
      catch (e: any) { job.log('illustrator', 'skip', `overview sheet (${msg(e)})`); }
      if (sheet) job.files.push({ name: 'contact-sheet.jpg', content: sheet });
      for (const x of shotFiles) job.files.push({ name: x.name, content: x.s.out! });
      for (const x of keep) job.files.push({ name: x.name, content: x.buf! });
      const csv = ['day,design,instagram,whatsapp_status,tiktok_facebook', ...copy.days.map((day) => [day.day, day.post ? `post-${day.post}-feed.png / post-${day.post}-story.png` : 'a product shot', day.instagram, day.status, day.tiktok].map(csvCell).join(','))].join('\n');
      job.files.push({ name: 'captions.csv', content: csv });
      job.files.push({ name: 'content-kit.zip', content: zip([...shotFiles.map((x) => ({ name: `photos/${x.name}`, data: x.s.out! })), ...keep.map((x) => ({ name: `designs/${x.name}`, data: x.buf! })), { name: 'captions.csv', data: csv }]) });

      // 7. The delivery
      const left = reviewed.filter((x) => !x.buf);
      const postsKept = [1, 2, 3, 4].filter((n) => keep.some((x) => x.group === `post-${n}`));
      const fallbacks = done.filter((s) => s.fallback);
      const missing = shots.filter((s) => !s.out);
      const passed = done.filter((s) => !s.fallback && !s.free);
      const citedCaps = [...cited.values()].filter((s) => s.id.startsWith('C'));
      const allNotes = reviewed.flatMap((x) => x.notes);
      job.deliverable = [
        `# Content Kit: ${d.name}`,
        `**${done.length} product photo${done.length === 1 ? '' : 's'}, a ${d.menu ? 'price list' : 'flyer'} in ${keep.filter((x) => x.group === 'flyer' && x.name.endsWith('.png')).length} sizes, ${postsKept.length} designed post${postsKept.length === 1 ? '' : 's'} (feed and story) and 7 days of captions.** \`contact-sheet.jpg\` shows everything at a glance; \`content-kit.zip\` has every file.`,
        copy.tip ? `*${copy.tip}*` : '',
        ...(usable.length ? [
          `## Your product photos`,
          ['| # | File | Use it for | Size (pixels) |', '|---|---|---|---|', ...shotFiles.map((x, i) => `| ${i + 1} | \`${x.name}\` | ${SHOT[x.s.kind].where}${x.s.fallback ? ` (${x.s.fallback})` : ''} | ${SHOT[x.s.kind].w} × ${SHOT[x.s.kind].h} |`)].join('\n'),
          `Every AI-made photo started from your own photo and was checked beside it by a separate AI (same product, same words on the label, same colours and shape, nothing added or cut off) before we kept it.${passed.length ? ` ${passed.length} passed.` : ''}${done.some((s) => s.free && s.kind === 'white') ? ' Where your photo was already on white, the marketplace photo was made from it directly, with no AI at all.' : ''}`,
          fallbacks.length ? `${list(fallbacks.map((s) => SHOT[s.kind].title.toLowerCase()))}: the AI version ${fallbacks.length === 1 ? 'was' : 'were'} not good enough to send${fallbacks.some((s) => s.fails.some((f) => /could not be made|limit/.test(f))) ? ' (or could not be made)' : ''}, so ${fallbacks.length === 1 ? 'it is' : 'they are'} your own photo on your colour instead. Ask for a revision and we try again.` : '',
          missing.length ? `Left out: ${list(missing.map((s) => SHOT[s.kind].title.toLowerCase()))}, because ${missing[0].own.white ? 'it could not be finished' : 'a marketplace photo has to be on pure white, and your photo is not on a plain background we could clean without AI'}.` : '',
        ] : []),
        `## Your ${d.menu ? 'price list' : 'flyer'}`,
        `- \`flyer-status.png\` for WhatsApp Status (1080 × 1920), \`flyer-square.png\` for an Instagram or Facebook post (1080 × 1080)`,
        `- \`flyer-a4.pdf\` and \`flyer-a4.png\` to print${qr ? ', with a QR code that opens a WhatsApp chat with you' : ''}`,
        `## Your posts`,
        ...postsKept.map((n) => { const f = keep.filter((x) => x.group === `post-${n}`); const p = copy.posts[n - 1]; const shown = f.find((x) => x.d.size === 'feed')?.d.headline ?? f[0]?.d.headline ?? p.headline; return `- **Post ${n}: ${shown}**: ${f.map((x) => `\`${x.name}\``).join(' and ')}. Post it on ${copy.days.find((x) => x.post === n)?.day ?? 'any day'}; the caption is below.`; }),
        left.length ? `- ${left.length === 1 ? 'One size' : `${left.length} sizes`} did not pass our final check, so we left ${left.length === 1 ? 'it' : 'them'} out rather than send a design with a problem: ${list(left.map((x) => x.label))}.` : '',
        `## Your week of captions`,
        `Also in \`captions.csv\`, to copy from your phone.`,
        ...copy.days.map((day) => [`### ${day.day}${day.post ? ` · post ${day.post}` : ' · a product photo'}`, `**Instagram**\n\n${quote(day.instagram)}`, `**WhatsApp Status**\n\n${quote(day.status)}`, `**TikTok / Facebook**\n\n${quote(day.tiktok)}`].join('\n\n')),
        `## Where the prices and facts come from`,
        `Every price and claim on the designs comes from your order form${citedCaps.length ? ' or one of your own Instagram captions, quoted below' : ''}. Anything we could not back up was left off, and a caption that needed a price you didn't give says **[price]**: fill it in before you post.`,
        cited.size ? ['| On the design | From |', '|---|---|', ...[...cited.values()].map((s) => `| ${money(s.price)} | ${s.label} |`)].join('\n') : '- No price was given on the order form, so none of the designs shows one.',
        `## Checks`,
        reviewLine('Every design', allNotes),
        `- Every line is fitted to its space by the layout, and each design measured itself for cut-off or overlapping text before the review.`,
        `## Changes`,
        `One revision is included: tell us what to change (words, colour, a different photo, more photos) and we remake the kit.`,
      ].filter(Boolean).join('\n\n') + headsUp([...brandNotes, ...notes]);

      // the cost of this job's models, against the target for a $1 job (shown in the step log)
      const cost = costLine(job);
      job.log('auditor', 'cost', cost.line);
      const openNotes = [...allNotes, ...left.map((x) => `${x.label} dropped: ${x.notes.join('; ')}`)];
      job.qa = { verdict: severe(allNotes).length || left.length || fallbacks.length ? 'revise' : 'pass', notes: [openNotes.join(' | ') || `${keep.length} designs reviewed`, `${calls} image calls`, cost.line].join(' | '), model: `rules + ${[...checkers].join(' + ') || MODELS.vision}` };
      await alertOwner(job, openNotes);
      job.status = 'delivered';
    } catch (e: any) {
      job.status = 'failed';
      job.error = String(e?.message ?? e);
      console.error('  ✗', job.error);
    }
    job.save();
    return job;
  },
};

const order = (s: Shot) => ['white', 'feed', 'square', 'story', 'jiji'].indexOf(s.kind);
const msg = (e: any) => String(e?.message ?? e).slice(0, 80);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const quote = (t: string) => String(t || '').split('\n').map((l) => `> ${l}`).join('\n');
const csvCell = (v: unknown) => { const s = v === undefined || v === null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export function ctaFor(d: BusinessDetails): { label: string; value?: string; kind: string } {
  const verb = ['beauty', 'creative', 'health', 'events', 'professional'].includes(d.kind) ? 'Book' : 'Order';
  const wa = realNumber(d.whatsapp) ? d.whatsapp : undefined, ph = realNumber(d.phone) ? d.phone : wa;
  const site = d.website?.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  if (d.cta === 'call' && ph) return { label: `Call to ${verb.toLowerCase()}`, value: prettyPhone(ph), kind: 'call' };
  if (d.cta === 'visit' && d.address) return { label: 'Visit us', value: d.address, kind: 'visit' };
  if (d.cta === 'website' && site) return { label: `${verb} online`, value: site, kind: 'website' };
  if (d.cta === 'dm' && d.instagram) return { label: 'DM us on Instagram', value: `@${d.instagram}`, kind: 'dm' };
  if (wa) return { label: `${verb} on WhatsApp`, value: prettyPhone(wa), kind: 'whatsapp' };
  if (ph) return { label: `Call to ${verb.toLowerCase()}`, value: prettyPhone(ph), kind: 'call' };
  if (d.instagram) return { label: 'DM us on Instagram', value: `@${d.instagram}`, kind: 'dm' };
  if (site) return { label: `${verb} online`, value: site, kind: 'website' };
  return { label: d.address ? 'Visit us' : `${verb} today`, value: d.address, kind: 'visit' };
}

function cleanCopy(c: any, d: BusinessDetails, product: string): KitCopy {
  const pc = (x: any, i: number): PostCopy => ({
    headline: cap(x?.headline, 44) || cap(words(d.promote || d.offer, 5), 40),
    short: cap(x?.short, 22) || cap(words(x?.headline || d.offer, 2), 22),
    sub: cap(x?.sub, 74) || undefined, eyebrow: cap(x?.eyebrow, 26) || undefined, label: cap(x?.label, 24) || cap(product, 24),
    price: typeof x?.price === 'string' ? x.price : undefined,
  });
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const rawDays: any[] = Array.isArray(c?.days) ? c.days : [];
  return {
    tip: cap(c?.tip, 200) || undefined,
    flyer: pc(c?.flyer, 0),
    posts: [0, 1, 2, 3].map((i) => pc(c?.posts?.[i], i)),
    days: days.map((day, i) => { const x = rawDays[i] ?? {}; const post = [1, 2, 3, 4].includes(Number(x.post)) ? Number(x.post) : [1, 0, 2, 0, 3, 4, 0][i]; return { day, post, instagram: String(x.instagram ?? '').trim().slice(0, 2200), status: String(x.status ?? '').trim().slice(0, 400), tiktok: String(x.tiktok ?? '').trim().slice(0, 400) }; }),
  };
}

// ---------- the design plan: which picture, which layout, which ground, for every size

/** Each post's picture: the hero, the cut-out (or square), the tall one, then whichever is left. The writer is told what
 *  each one shows before it writes, so a post's words and price are about the product in its own picture. */
export function postPhotos(pics: Pics): (KitPhoto | undefined)[] {
  const taken = new Set<string>();
  const first = (...xs: (KitPhoto | undefined)[]) => { const p = xs.find((x) => x && !taken.has(x.uri)) ?? xs.find(Boolean); if (p) taken.add(p.uri); return p; };
  return [first(pics.hero), first(pics.cut, pics.square, pics.extra, pics.hero), first(pics.tall, pics.extra, pics.more, pics.square, pics.hero), first(pics.square, pics.extra, pics.more, pics.tall, pics.hero)];
}

export type Planned = { name: string; label: string; group: string; d: KitDesign; kind: 'png' | 'pdf'; scale?: number; buf?: Buffer; notes: string[]; tries: number; short?: string };
export function planDesigns(o: {
  d: BusinessDetails; style: KitStyle; colour: string; logo?: string; pics: Pics;
  copy: KitCopy; cta: { label: string; value?: string; kind: string }; qr?: string; location: string; product: string;
  priceFor: (ref?: string) => string | undefined; flyerPrice?: string; items: { name: string; price?: string }[];
}): Planned[] {
  const { d, style, pics, copy } = o;
  const footer = [d.instagram && o.cta.kind !== 'dm' ? `@${d.instagram}` : '', o.location, d.website && o.cta.kind !== 'website' ? d.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : ''].filter(Boolean) as string[];
  const base = { style, business: d.name, colour: o.colour, logo: o.logo, cta: o.cta, footer };
  const out: Planned[] = [];
  const add = (name: string, label: string, group: string, kd: KitDesign, kind: 'png' | 'pdf' = 'png', scale?: number, short?: string) => out.push({ name, label, group, d: kd, kind, scale, notes: [], tries: 0, short });

  // the flyer: a price list when they gave one, else a promo flyer on the hero (the tall shot for Status)
  const priceList = o.items.length >= 3;
  const fc = copy.flyer;
  // one flyer in three sizes, on the hero shot (the tall shot is left for post 3, so no two designs look alike)
  const flyerPic = (_size: KitSize) => pics.hero ?? pics.cut;
  for (const size of ['status', 'square', 'a4'] as KitSize[]) {
    const photo = flyerPic(size);
    const layout: KitLayout = priceList ? 'index' : !photo ? 'type' : size === 'status' && layoutsFor(photo, size).includes('poster') ? 'poster' : size === 'square' ? (layoutsFor(photo, size).includes('split') ? 'split' : 'band') : 'band';
    const kd: KitDesign = { ...base, size, layout, photo, headline: priceList ? (fc.short && fc.short.length <= 18 ? fc.short : 'Price list') : fc.headline, accentWords: 1, sub: fc.sub, eyebrow: fc.eyebrow ?? (o.location || undefined), price: priceList ? undefined : o.flyerPrice, qr: o.qr, items: priceList ? o.items : undefined, ground: photo ? 'base' : 'accent', caption: undefined };
    add(`flyer-${size}.png`, `flyer, ${size === 'status' ? 'WhatsApp Status' : size === 'square' ? 'square post' : 'A4'}`, 'flyer', kd, 'png', size === 'a4' ? 2 : 1, priceList ? undefined : fc.short);
  }
  add('flyer-a4.pdf', 'flyer, A4 PDF', 'flyer', { ...out[out.length - 1].d }, 'pdf');

  // the 4 posts: each picture to the layout it suits best, no two posts in the same layout
  // each post on a different picture while there are enough: the hero, the cut-out (or square), the tall one, then
  // whichever is left (their own second or third photo)
  const [p1, p2, p3, p4] = postPhotos(pics);
  const want: { photo?: KitPhoto; prefer: KitLayout[]; ground: KitDesign['ground'] }[] = [
    { photo: p1, prefer: style === 'studio' ? ['split', 'polaroid', 'band'] : ['polaroid', 'split', 'band'], ground: 'base' },
    { photo: p2, prefer: ['stage', 'band', 'split', 'polaroid'], ground: p2?.cut ? 'accent' : 'deep' },
    { photo: p3, prefer: ['poster', 'band', 'polaroid', 'split'], ground: 'base' },
    { photo: p4, prefer: ['band', 'split', 'polaroid'], ground: 'deep' },
  ];
  const typeGrounds: KitDesign['ground'][] = ['accent', 'deep', 'base', 'accent'];
  const used = new Map<KitSize, Set<KitLayout>>([['feed', new Set()], ['story', new Set()]]);
  want.forEach((w, i) => {
    const pcopy = copy.posts[i];
    const price = o.priceFor(pcopy.price);
    for (const size of ['feed', 'story'] as KitSize[]) {
      const fits = layoutsFor(w.photo, size);
      const pick = w.photo ? w.prefer.find((l) => fits.includes(l) && !used.get(size)!.has(l)) ?? w.prefer.find((l) => fits.includes(l)) ?? safeLayout(w.photo) : 'type';
      used.get(size)!.add(pick);
      add(`post-${i + 1}-${size}.png`, `post ${i + 1}, ${size === 'feed' ? 'feed' : 'story'}`, `post-${i + 1}`, {
        ...base, size, layout: pick, photo: w.photo, headline: pcopy.headline, accentWords: pcopy.headline.split(/\s+/).length > 3 ? 2 : 1,
        sub: pcopy.sub, eyebrow: pcopy.eyebrow ?? (i === 0 ? o.location || undefined : undefined), price, caption: pcopy.label,
        ground: w.photo ? (pick === 'poster' ? 'base' : w.ground) : typeGrounds[i],
      }, 'png', undefined, pcopy.short);
    }
  });
  return out;
}

/** Render, measure, review; re-set a flagged design up to twice (shorter words, then the safest layout); a size that
 *  still has a problem a customer would see is left out. The reviewer's notes stay in the job, never the delivery. */
// dry-run test hook: KIT_TEST_MISMATCH=1 makes the first review say post 4's words don't match its photo
let mismatchFired = false;
const testMismatch = (names: string[]) => (process.env.KIT_TEST_MISMATCH === '1' && !mismatchFired && names.includes('post-4-feed.png') && (mismatchFired = true)
  ? ['post-4-feed', 'post-4-story'].map((file) => ({ file, note: "Text says 'MAIN PRODUCT' but the photo shows another product - product name does not match the image." })) : []);

export async function reviewLoop(job: Job, set: Planned[], business: string, hero?: KitPhoto): Promise<Planned[]> {
  const render = async (items: Planned[]) => {
    const layout: unknown[] = [];
    let bufs: Buffer[] = [];
    try { bufs = await renderPages(items.map((x) => ({ html: kitHtml(x.d), w: KIT_SIZES[x.d.size][0], h: KIT_SIZES[x.d.size][1], kind: x.kind, scale: x.scale })), layout); }
    catch (e: any) { job.log('illustrator', 'skip', `render failed (${msg(e)}); trying one at a time`); }
    for (const [i, x] of items.entries()) {
      if (!bufs[i]) { try { const one: unknown[] = []; bufs[i] = (await renderPages([{ html: kitHtml(x.d), w: KIT_SIZES[x.d.size][0], h: KIT_SIZES[x.d.size][1], kind: x.kind, scale: x.scale }], one))[0]; layout[i] = one[0]; } catch (e: any) { x.buf = undefined; x.notes = [`could not be rendered (${msg(e)})`]; continue; } }
      x.buf = bufs[i]; x.tries++;
      x.notes = layoutNotes(layout[i] as KitNote);
      if (process.env.KIT_DEBUG_DIR && x.kind === 'png') { try { mkdirSync(process.env.KIT_DEBUG_DIR, { recursive: true }); writeFileSync(join(process.env.KIT_DEBUG_DIR, `r${x.tries}-${x.name}`), x.buf); writeFileSync(join(process.env.KIT_DEBUG_DIR, `r${x.tries}-${x.name}.txt`), x.notes.join('\n')); } catch { /* debug only */ } }
    }
  };
  const look = async (items: Planned[]) => {
    const pngs = items.filter((x) => x.kind === 'png' && x.buf);
    const thumbs: { x: Planned; jpg: Buffer }[] = [];
    for (const x of pngs) { try { thumbs.push({ x, jpg: await ffmpeg({ 'in.png': x.buf! }, (f, o) => ['-i', f['in.png'], '-vf', `scale=${x.d.size === 'a4' ? 600 : 540}:-2,format=yuvj420p`, '-q:v', '5', '-frames:v', '1', ...T1, o], 'jpg') }); } catch { /* a still that won't encode is skipped, not fatal */ } }
    if (!thumbs.length) return;
    job.log('auditor', 'look', `reviewing ${thumbs.length} design${thumbs.length === 1 ? '' : 's'} with ${MODELS.vision.split('/')[1]}`);
    try {
      const r = parseJson<{ notes: { file: string; note: string }[] }>(await llm(job, 'auditor', [
        { role: 'system', content: 'You review finished social media posts and flyers for a small business before they go to the customer. Each image is named. List concrete problems only, per image: text cut off or overlapping, text too small to read on a phone, a word broken or hyphenated badly, the logo cropped or distorted, a price that is hard to read, the product hidden behind text, an empty or broken-looking area, a placeholder, low contrast, a spelling mistake, words or a price that name a different product than the photo shows. Do not comment on taste or suggest new ideas. Reply JSON only: {"notes":[{"file": the image name, "note": one short specific problem}]} (empty if they look professionally made).' },
        { role: 'user', content: [{ type: 'text', text: `${business}: ${thumbs.length} designs.` }, ...thumbs.flatMap(({ x, jpg }) => [{ type: 'text' as const, text: x.name.replace(/\.png$/, '') }, { type: 'image_url' as const, image_url: { url: dataUri(jpg, 'image/jpeg') } }])] },
      ], 'look at every design', { model: MODELS.vision, maxTokens: 700, json: true, maxUsd: 0.12, dry: () => JSON.stringify({ notes: testMismatch(thumbs.map((t) => t.x.name)) }) }), { notes: [] });
      for (const n of r.notes ?? []) { const x = thumbs.find((t) => t.x.name.replace(/\.png$/, '') === String(n?.file ?? '').replace(/\.png$/, '').trim())?.x; if (x && n.note) x.notes.push(String(n.note).slice(0, 160)); }
    } catch (e: any) { if (e instanceof SpendRefused) throw e; job.log('auditor', 'skip', `vision review unavailable (${msg(e)}); the layout check still applied`); }
  };
  const pdfTwin = (x: Planned) => set.find((y) => y.kind === 'pdf' && x.kind === 'png' && y.group === x.group && y.d.size === x.d.size);
  await render(set);
  await look(set);
  const MISMATCH = /do(es)?n'?t match|do(es)? not match|different product|wrong (photo|picture|product)|not the (same )?product/i;
  const mismatched = new Set(set.filter((x) => x.group.startsWith('post-') && x.notes.some((n) => MISMATCH.test(n))).map((x) => x.group));
  // the words are about the main product, the photo shows another one: the post moves onto the main product's photo
  // (both sizes) and is looked at once more, rather than leaving the kit a post short
  const moved = hero ? set.filter((x) => x.kind === 'png' && mismatched.has(x.group) && x.d.photo && x.d.photo.uri !== hero.uri) : [];
  if (moved.length) {
    job.log('illustrator', 'revise', `${[...new Set(moved.map((x) => x.label.replace(/,.*$/, '')))].join(', ')}: the words name the main product, so the post moves onto its photo`);
    for (const x of moved) { x.d = { ...x.d, photo: hero, layout: safeLayout(hero), ground: 'base', tight: true }; x.notes = []; }
    await render(moved);
    await look(moved);
  }
  const flagged = () => set.filter((x) => x.kind === 'png' && x.notes.length);
  for (let round = 1; round <= roundsFor(flagged().flatMap((x) => x.notes)); round++) {
    const fix = flagged();
    job.log('illustrator', 'revise', `round ${round}: re-setting ${fix.length} design${fix.length === 1 ? '' : 's'} (${round === 1 ? 'shorter words, smaller type' : 'the safest layout'})`);
    for (const x of fix) {
      x.d = { ...x.d, tight: true, headline: x.d.headline.split(/\s+/).length > 3 ? shortOf(x, set) : x.d.headline, sub: round === 2 ? undefined : x.d.sub };
      if (round === 2) x.d = { ...x.d, layout: x.d.layout === 'index' ? 'index' : safeLayout(x.d.photo), ground: 'base' };
      const twin = pdfTwin(x); if (twin) twin.d = { ...x.d };
    }
    const twins = fix.map(pdfTwin).filter((y): y is Planned => !!y);
    await render([...fix, ...twins]);
    await look(fix);
  }
  // a design still showing a problem a customer would see is left out (its PDF twin too); a post whose words name a
  // different product than its photo goes in every size, since the other size carries the same words on the same photo
  const wrongPosts = new Set(set.filter((x) => x.group.startsWith('post-') && x.notes.some((n) => MISMATCH.test(n))).map((x) => x.group));
  for (const x of set.filter((x) => wrongPosts.has(x.group) && !x.notes.some((n) => MISMATCH.test(n)))) x.notes.push('its other size shows a product its words do not match');
  for (const x of set.filter((x) => x.kind === 'png' && (severe(x.notes).length || wrongPosts.has(x.group) || !x.buf))) {
    job.log('auditor', 'drop', `${x.label}: ${x.notes.join('; ') || 'not rendered'}`);
    x.buf = undefined;
    const twin = pdfTwin(x); if (twin) twin.buf = undefined;
  }
  return set;
}
// the writer's short form of the same hook
const shortOf = (x: Planned, _set: Planned[]) => x.short || x.d.headline.split(/\s+/).slice(0, 3).join(' ');

/** One picture of the whole kit: their photos, the product shots and every design, labelled. */
async function overviewSheet(name: string, owns: Own[], shots: { buf: Buffer; label: string }[], designs: { buf: Buffer; label: string }[]): Promise<Buffer> {
  const { htmlToPng } = await import('../browser.ts');
  const W = 1800, P = 60, G = 22;
  const thumb = async (b: Buffer, max: number) => dataUri(await shrink(b, max, 5), 'image/jpeg');
  const row = async (xs: { buf: Buffer; label: string }[], h: number) => (await Promise.all(xs.map(async (x) => `<figure><img src="${await thumb(x.buf, 700)}" style="height:${h}px"><figcaption>${esc(x.label)}</figcaption></figure>`))).join('');
  const before = owns.map((p) => ({ buf: p.small, label: `Your photo ${p.n}${p.why ? ` (not used: ${p.why})` : ''}` }));
  const sections = [
    before.length ? `<h2>Your photo${before.length === 1 ? '' : 's'}</h2><div class="row">${await row(before, 260)}</div>` : '',
    shots.length ? `<h2>Product shots</h2><div class="row">${await row(shots, 300)}</div>` : '',
    designs.length ? `<h2>Flyer and posts</h2><div class="row wrap">${await row(designs, 420)}</div>` : '',
  ].join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;600&display=block" rel="stylesheet"><style>
*{box-sizing:border-box;margin:0}html,body{width:${W}px;background:#F5F3EF;color:#1B1A17;font-family:Geist,Arial,sans-serif}body{padding:${P}px}
h1{font-size:40px;font-weight:600;letter-spacing:-.02em;margin-bottom:28px}h2{font-size:15px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:#6B675F;margin:30px 0 14px}
.row{display:flex;gap:${G}px;flex-wrap:wrap;align-items:flex-start}figure img{display:block;border-radius:6px;box-shadow:0 0 0 1px #E2DED6}
figcaption{font-size:14px;color:#6B675F;margin-top:8px;max-width:420px}
</style></head><body><h1>${esc(name)}: your content kit</h1>${sections}</body></html>`;
  // measure the page height by rendering tall, then trimming the empty foot
  const rows = (n: number, h: number, per: number) => Math.ceil(n / per) * (h + 60);
  const H = P * 2 + 80 + (before.length ? 340 : 0) + (shots.length ? rows(shots.length, 300, 5) + 60 : 0) + (designs.length ? rows(designs.length, 420, 6) + 60 : 0);
  const png = await htmlToPng(html, W, H);
  return ffmpeg({ 'in.png': png }, (f, o) => ['-i', f['in.png'], '-vf', 'format=yuvj420p', '-q:v', '3', '-frames:v', '1', ...T1, o], 'jpg');
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** What the job's models cost, by kind, against the $1 target. */
export function costLine(job: Job): { line: string; total: number; parts: Record<string, number> } {
  const parts: Record<string, number> = {};
  for (const r of job.receipt) {
    const k = /nano-banana-pro/.test(r.vendor) ? 'Nano Banana Pro' : /nano-banana/.test(r.vendor) ? 'Nano Banana' : /instagram|aisa/i.test(r.vendor) ? 'Instagram read' : r.agent === 'analyst' ? 'fingerprints' : /check .* against/.test(r.reason) ? 'side-by-side checks' : /look at every design/.test(r.reason) ? 'design review' : r.agent === 'writer' ? 'writing' : r.agent === 'auditor' ? 'claim check' : r.agent === 'illustrator' ? 'stylist' : r.vendor;
    parts[k] = (parts[k] ?? 0) + r.usd;
  }
  const total = job.spentUsd();
  const line = `model spend $${total.toFixed(3)}${DRY ? ' (dry: listed prices)' : ''} (target under $${TARGET_USD.toFixed(2)}): ${Object.entries(parts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} $${v.toFixed(3)}`).join(', ')}`;
  return { line, total, parts };
}
export const IMAGE_PRICES = { pro: IMAGE_USD[PRO], cheap: IMAGE_USD[CHEAP] };
