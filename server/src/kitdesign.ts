// Content Kit designs: the flyer (WhatsApp Status, square post, A4 with a WhatsApp QR) and the designed posts (4:5 feed
// and 9:16 story), typeset in the owner's house style on top of the shared photo pipeline's pictures:
// - one loud accent (the brand colour, pushed to a saturated one if it is muted), one ground, one ink tinted to it;
// - one display face set big, tight and in capitals, with the last words of the headline in the accent; labels small,
//   tracked capitals or mono; a plain body face;
// - photos keep their true shape and sit on the ground or bleed to the edge, never on a tinted card; one framing device
//   per design at most (a polaroid with tape, a cut-out standing on colour);
// - no blobs, glows or gradients: blocks of solid colour carry text that sits over a photo.
// Layouts are real compositions, not colour swaps, and which ones a photo may use depends on its shape and whether it is
// a clean cut-out: band (photo top, words below), split (photo beside or under the words), stage (a cut-out product on
// the accent), polaroid (the photo framed and taped on a dark or paper ground), poster (a tall photo full-bleed with the
// words in solid blocks), type (no photo: the words are the design), and index (a price list as big numbered rows).
// Every text box shrinks until it fits; the page then measures itself and reports anything still cut off, overlapping
// or off the canvas (window.POSTER_NOTE), so code catches a broken layout before the vision review does.
import { esc, money, spacedPhones } from './flyer.ts';
import { palette, pickAccent, contrast, fromHex } from './site/color.ts';

export type KitSize = 'feed' | 'story' | 'status' | 'square' | 'a4';
export const KIT_SIZES: Record<KitSize, [number, number]> = { feed: [1080, 1350], story: [1080, 1920], status: [1080, 1920], square: [1080, 1080], a4: [794, 1123] };
export type KitLayout = 'band' | 'split' | 'stage' | 'polaroid' | 'poster' | 'type' | 'index';
export type KitStyle = 'poster' | 'studio' | 'reel';
/** A picture from the pipeline: a data URI, its pixel size, whether it is a clean cut-out (transparent PNG). */
export type KitPhoto = { uri: string; w: number; h: number; cut: boolean; focus?: number /* 0 top … 1 bottom: where the product sits */; what?: string /* what the photo shows, from its fingerprint */ };
export type KitItem = { name: string; price?: string };
export type KitDesign = {
  size: KitSize; layout: KitLayout; style: KitStyle;
  business: string; colour?: string; logo?: string; photo?: KitPhoto;
  eyebrow?: string; headline: string; accentWords?: number; sub?: string; price?: string;
  cta: { label: string; value?: string; kind?: string }; footer?: string[]; qr?: string;
  items?: KitItem[]; note?: string; caption?: string;
  ground?: 'base' | 'deep' | 'accent'; // the rhythm across a set: most on the style's ground, one deep, one on the accent
  tight?: boolean; // a re-render after the review: smaller type caps, more air
};
export type KitNote = { overflow: string[]; overlaps: string[]; out: string[]; hidden?: number };

/** Which layouts a picture can carry. A cut-out on colour is the stage; a full-bleed poster needs a tall real photo. */
export function layoutsFor(photo: KitPhoto | undefined, size: KitSize): KitLayout[] {
  if (!photo) return ['type'];
  const tall = photo.h / photo.w >= 1.45, wide = photo.w / photo.h > 1.25;
  const out: KitLayout[] = [];
  if (photo.cut) out.push('stage', 'band', 'split');
  else {
    if (tall && (size === 'story' || size === 'status')) out.push('poster');
    out.push('polaroid', 'band', 'split');
    if (wide) out.splice(out.indexOf('polaroid'), 1); // a wide photo in a polaroid reads as a postcard, too small
  }
  return out;
}
/** The layout that is always safe for this picture: words never sit on the photo. */
export const safeLayout = (photo?: KitPhoto): KitLayout => (photo ? 'band' : 'type');

/** The type system by kind of business (house pairs: Anton for food, Big Shoulders for beauty and creative work,
 *  condensed Archivo with mono labels for shops and everything else). */
export function styleFor(kind?: string): KitStyle {
  return kind === 'food' || kind === 'events' ? 'poster' : kind === 'beauty' || kind === 'creative' || kind === 'health' ? 'reel' : 'studio';
}

const TYPE: Record<KitStyle, { fonts: string; display: string; weight: number; stretch?: string; body: string; label: string; labelCase: string; track: string; hand?: string; ground: string; ink: string; deep: string; onDeep: string; radius: string; leading: number }> = {
  poster: { fonts: 'family=Anton&family=Barlow:wght@500;600;700&family=Caveat:wght@700', display: "'Anton', Impact, sans-serif", weight: 400, body: "'Barlow', Arial, sans-serif", label: "'Barlow', Arial, sans-serif", labelCase: 'uppercase', track: '.16em', hand: "'Caveat', cursive", ground: '#f6efe3', ink: '#1b1410', deep: '#17110d', onDeep: '#f5ede0', radius: '3px', leading: 0.9 },
  studio: { fonts: 'family=Archivo:wdth,wght@62..125,400..900&family=IBM+Plex+Mono:wght@500;600', display: "'Archivo', Arial, sans-serif", weight: 800, stretch: '72%', body: "'Archivo', Arial, sans-serif", label: "'IBM Plex Mono', monospace", labelCase: 'uppercase', track: '.06em', ground: '#e9e7e2', ink: '#121212', deep: '#141414', onDeep: '#efede8', radius: '2px', leading: 0.9 },
  reel: { fonts: 'family=Big+Shoulders+Display:wght@800;900&family=Instrument+Sans:wght@500;600;700', display: "'Big Shoulders Display', Impact, sans-serif", weight: 800, body: "'Instrument Sans', Arial, sans-serif", label: "'Instrument Sans', Arial, sans-serif", labelCase: 'uppercase', track: '.16em', ground: '#ffffff', ink: '#14110c', deep: '#14110c', onDeep: '#f7f3ec', radius: '10px', leading: 0.9 },
};
const DEFAULT_ACCENT: Record<KitStyle, string> = { poster: '#E03A1E', studio: '#C8321F', reel: '#C39A35' };

const ICON: Record<string, string> = {
  whatsapp: '<path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.2 13.9c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .6l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.3 1.4 2.6 1.6.3.1.5.1.7-.1l.9-1.1c.2-.3.4-.2.7-.1l1.9.9c.3.1.5.2.5.3.1.2.1.6-.1 1.2z"/>',
  call: '<path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/>',
  visit: '<path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/>',
  dm: '<path d="M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zm0 2a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3zm5 3.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM17.3 5.6a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2z"/>',
  website: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2c.9 1.3 1.6 2.6 2 4h-4c.4-1.4 1.1-2.7 2-4zM4.3 14a8 8 0 0 1 0-4h3.4a16 16 0 0 0 0 4zm.8 2h3a13 13 0 0 0 1.4 3.6A8 8 0 0 1 5.1 16zm3-8h-3a8 8 0 0 1 4.4-3.6C8.9 5.5 8.4 6.7 8.1 8zM12 20c-.9-1.3-1.6-2.6-2-4h4c-.4 1.4-1.1 2.7-2 4zm2.3-6H9.7a15 15 0 0 1 0-4h4.6a15 15 0 0 1 0 4zm.2 5.6c.6-1.1 1.1-2.3 1.4-3.6h3a8 8 0 0 1-4.4 3.6zm1.8-5.6a16 16 0 0 0 0-4h3.4a8 8 0 0 1 0 4z"/>',
};

/** The headline with its last `n` words in the accent (house rule R4: same face, the colour changes). */
function headlineHtml(t: string, n = 1): string {
  const words = t.trim().split(/\s+/);
  const k = Math.max(0, Math.min(n, words.length - 1));
  if (!k) return esc(t);
  return `${esc(words.slice(0, -k).join(' '))} <span class="acc">${esc(words.slice(-k).join(' '))}</span>`;
}

export function kitHtml(d: KitDesign): string {
  const [W, H] = KIT_SIZES[d.size];
  const u = W / 100;
  const T = TYPE[d.style];
  const tall = d.size === 'story' || d.size === 'status';
  const a4 = d.size === 'a4';
  const sq = d.size === 'square';
  const accent = pickAccent(d.colour, [], DEFAULT_ACCENT[d.style]);
  const photo = d.photo;
  const layout: KitLayout = d.layout === 'index' ? 'index' : !photo ? 'type' : layoutsFor(photo, d.size).includes(d.layout) ? d.layout : safeLayout(photo);
  // grounds: the style's own, a deep one, or the accent (the stage always stands on the accent)
  const groundKind = layout === 'stage' ? 'accent' : d.ground ?? (layout === 'polaroid' && d.style === 'poster' ? 'deep' : 'base');
  const pl = palette(accent, 'light'), pd = palette(accent, 'dark');
  const fill = pl.brand, onFill = pl.onBrand;
  let bg = T.ground, ink = T.ink, accText = pl.accentOnLight;
  if (groundKind === 'deep') { bg = T.deep; ink = T.onDeep; accText = pd.accentOnDark; }
  if (groundKind === 'accent') { bg = fill; ink = onFill; accText = contrast(fromHex(onFill), fromHex(fill)) > 4 ? onFill : ink; }
  const darkGround = groundKind === 'deep' || (groundKind === 'accent' && onFill.toLowerCase() !== '#000000' && contrast(fromHex(onFill), [255, 255, 255]) < 1.5);
  const muted = darkGround ? 'rgba(255,255,255,.74)' : groundKind === 'accent' ? `${ink}cc` : 'rgba(0,0,0,.62)';
  const line = darkGround ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.16)';
  // the button: the accent fill on base and deep grounds; on the accent ground it turns ink
  const btnBg = groundKind === 'accent' ? T.deep : fill, btnInk = groundKind === 'accent' ? T.onDeep : onFill;
  // the price tag: on the accent ground it is paper; elsewhere the accent
  const tagBg = groundKind === 'accent' ? T.onDeep : fill, tagInk = groundKind === 'accent' ? T.deep : onFill;
  const pad = u * (a4 ? 7 : 6);
  const cap = d.tight ? 0.86 : 1;

  const mark = (onPhoto: boolean) => `<div class="mark${onPhoto ? ' chip' : ''}" data-box="mark">${d.logo ? `<span class="logo"><img src="${d.logo}" alt=""></span>` : ''}<b data-fit>${esc(d.business)}</b></div>`;
  const eyebrow = d.eyebrow ? `<div class="eye" data-box="eye"><span data-fit>${esc(d.eyebrow)}</span></div>` : '';
  const h1 = (cls = '') => `<div class="h1 ${cls}" data-fit data-box="h1" data-min=".3"><div>${headlineHtml(d.headline, d.accentWords ?? 1)}</div></div>`;
  // the eyebrow travels with the headline: the pair sits at the foot of the space the headline may fill, so a short
  // headline never leaves the eyebrow stranded at the top with a hole under it
  const head = () => (d.eyebrow ? `<div class="hd">${eyebrow}${h1()}</div>` : h1());
  const sub = d.sub ? `<div class="sub" data-fit data-box="sub" data-min=".6">${esc(d.sub)}</div>` : '';
  const tag = (cls = '') => (d.price ? `<div class="tag ${cls}" data-box="tag" data-layer="over"><span data-fit>${esc(money(d.price))}</span></div>` : '');
  const ctaBtn = `<div class="cta" data-box="cta"><svg viewBox="0 0 24 24">${ICON[d.cta.kind ?? 'whatsapp'] ?? ICON.whatsapp}</svg><div class="ctat"><i data-fit>${esc(d.cta.label)}</i>${d.cta.value ? `<b data-fit>${esc(spacedPhones(d.cta.value))}</b>` : ''}</div></div>`;
  const qr = d.qr && a4 ? `<div class="qr" data-box="qr">${d.qr}<span>Scan to chat on WhatsApp</span></div>` : '';
  const foot = d.footer?.length ? `<div class="foot" data-fit data-box="foot">${d.footer.map((x) => esc(spacedPhones(x))).join('<i>·</i>')}</div>` : '';
  const act = `<div class="act">${qr}${ctaBtn}</div>${foot}`;
  const img = (fitMode: 'cover' | 'contain', pos = '50% 50%') => photo ? `<img class="pic ${fitMode}" src="${photo.uri}" style="object-position:${pos}" alt="">` : '';
  const focus = `50% ${Math.round((photo?.focus ?? 0.5) * 100)}%`;

  // --- geometry per layout (px), then the markup
  let body = '', css = '';
  if (layout === 'band') {
    const pH = Math.round(H * (tall ? 0.53 : sq ? 0.5 : a4 ? 0.46 : 0.55));
    css = `.ph{position:absolute;left:0;top:0;width:${W}px;height:${pH}px;overflow:hidden;background:${photo!.cut ? pl.tint : bg}}
.ph .pic.contain{position:absolute;inset:${8 * u}px ${10 * u}px ${6 * u}px;width:auto;height:auto;max-width:calc(100% - ${20 * u}px);max-height:calc(100% - ${14 * u}px);margin:auto}
.copy{position:absolute;left:${pad}px;right:${pad}px;top:${pH + 5 * u}px;bottom:${pad}px;display:flex;flex-direction:column;gap:${(tall ? 2.6 : 1.8) * u}px}
.tag{position:absolute;right:${pad}px;bottom:${H - pH - 2.5 * u}px}`; // straddles the photo's edge, clear of the words
    body = `<div class="ph" data-box="photo">${img(photo!.cut ? 'contain' : 'cover', focus)}</div>${mark(true)}${tag()}<div class="copy">${head()}${sub}${act}</div>`;
  } else if (layout === 'split') {
    if (tall || a4) {
      // words on top, the photo bleeding off the bottom, a hairline and the number between
      const pTop = Math.round(H * (a4 ? 0.47 : 0.46)), pBot = Math.round(H - (a4 ? 23 : 26) * u - (a4 && d.qr ? 6 * u : 0));
      css = `.top{position:absolute;left:${pad}px;right:${pad}px;top:${pad}px;height:${pTop - pad - 4 * u}px;display:flex;flex-direction:column;gap:${2.2 * u}px}
.rule{position:absolute;left:${pad}px;right:${pad}px;top:${pTop - 2.4 * u}px;border-top:2px solid ${ink}}
.ph{position:absolute;left:0;right:0;top:${pTop}px;height:${pBot - pTop}px;overflow:hidden;background:${photo!.cut ? pl.tint : bg}}
.ph .pic.contain{position:absolute;inset:${4 * u}px;width:calc(100% - ${8 * u}px);height:calc(100% - ${8 * u}px)}
.bot{position:absolute;left:${pad}px;right:${pad}px;top:${pBot + 3 * u}px;bottom:${pad * 0.8}px;display:flex;flex-direction:column;gap:${1.6 * u}px;justify-content:flex-end}
.tag{position:absolute;right:${pad}px;top:${pTop + 4 * u}px}`;
      body = `<div class="top">${mark(false)}${head()}${sub}</div><div class="rule"></div><div class="ph" data-box="photo">${img(photo!.cut ? 'contain' : 'cover', focus)}</div>${tag()}<div class="bot">${act}</div>`;
    } else {
      // feed and square: the photo takes the right side, full height; the words stand in a column on the left
      const pX = Math.round(W * 0.47);
      css = `.ph{position:absolute;left:${pX}px;right:0;top:0;bottom:0;overflow:hidden;background:${photo!.cut ? pl.tint : bg}}
.ph .pic.contain{position:absolute;inset:${6 * u}px ${4 * u}px;width:calc(100% - ${8 * u}px);height:calc(100% - ${12 * u}px)}
.col{position:absolute;left:${pad}px;top:${pad}px;bottom:${pad}px;width:${pX - pad - 5 * u}px;display:flex;flex-direction:column;gap:${2 * u}px}
.col .cta{flex-direction:column;align-items:stretch;gap:${1.2 * u}px;padding:${2.4 * u}px ${3 * u}px}
.col .cta svg{width:${5 * u}px;height:${5 * u}px;align-self:flex-start}
.col .ctat{flex:none}
.tag{position:absolute;right:${pad * 0.7}px;top:${pad}px}`; // on the photo's top corner, away from the column
      body = `<div class="ph" data-box="photo">${img(photo!.cut ? 'contain' : 'cover', focus)}</div><div class="col">${mark(false)}${head()}${sub}${act}</div>${tag()}`;
    }
  } else if (layout === 'stage') {
    // a cut-out product standing large on the accent; the headline above it, a paper price tag beside it
    const hBot = Math.round(H * (tall ? 0.37 : sq ? 0.36 : a4 ? 0.36 : 0.37));
    const actH = (tall ? 21 : a4 ? (d.qr ? 30 : 22) : sq ? 19 : 21) * u;
    css = `.top{position:absolute;left:${pad}px;right:${pad}px;top:${pad}px;height:${hBot - pad}px;display:flex;flex-direction:column;gap:${1.8 * u}px}
.ph{position:absolute;left:${pad}px;right:${pad}px;top:${hBot + 3 * u}px;bottom:${actH + pad * 0.6}px}
.ph .pic.contain{width:100%;height:100%;filter:drop-shadow(0 ${1.6 * u}px ${1.4 * u}px rgba(0,0,0,.28))}
.bot{position:absolute;left:${pad}px;right:${pad}px;bottom:${pad * 0.8}px;height:${actH - pad * 0.3}px;display:flex;flex-direction:column;gap:${1.4 * u}px;justify-content:flex-end}
.tag{position:absolute;right:${pad}px;top:${hBot + 5 * u}px}`;
    body = `<div class="top">${mark(false)}${head()}</div><div class="ph" data-box="photo">${img('contain')}</div>${tag()}<div class="bot">${sub}${act}</div>`;
  } else if (layout === 'polaroid') {
    // the photo framed as a print with a strip of tape, tilted; the words below
    // the print is sized to leave the words at least ~40% of the canvas (a tall photo makes a narrower print)
    const ratio = Math.min(1.25, Math.max(0.8, photo!.h / photo!.w));
    const fy = Math.round(tall ? H * 0.1 : pad + (sq ? 0 : 13 * u));
    const maxFh = sq ? H - 2 * pad : H * (tall ? 0.5 : a4 ? 0.5 : 0.46);
    let fw = Math.round(W * (tall ? 0.8 : sq ? 0.5 : a4 ? 0.66 : 0.6));
    let fh = Math.round((fw - 4.4 * u) * ratio + 13 * u);
    if (fh > maxFh) { fh = Math.round(maxFh); fw = Math.round((fh - 13 * u) / ratio + 4.4 * u); }
    const fx = Math.round(sq ? W - pad - fw : (W - fw) / 2);
    const below = fy + fh + 6 * u;
    css = `.pol{position:absolute;left:${fx}px;top:${fy}px;width:${fw}px;height:${fh}px;background:#f6f0e4;padding:${2.2 * u}px ${2.2 * u}px ${10.5 * u}px;transform:rotate(-3deg);box-shadow:0 ${2.4 * u}px ${5 * u}px rgba(0,0,0,.4)}
.pol .in{width:100%;height:100%;overflow:hidden;background:#ddd}
.pol .capn span{display:block;white-space:nowrap;overflow:hidden;max-width:100%}
.pol .capn{position:absolute;left:${2.6 * u}px;right:${2.6 * u}px;bottom:${2.4 * u}px;height:${6 * u}px;display:flex;align-items:center;color:#1b1410;font-family:${T.hand ?? T.label};font-size:${(T.hand ? 6 : 3) * u}px;${T.hand ? '' : `text-transform:uppercase;letter-spacing:${T.track};`}white-space:nowrap;overflow:hidden}
.tape{position:absolute;left:50%;top:${-2.2 * u}px;width:${20 * u}px;height:${5 * u}px;margin-left:${-10 * u}px;background:${fill};opacity:.88;transform:rotate(4deg)}
${sq ? `.copy{position:absolute;left:${pad}px;top:${pad}px;bottom:${pad}px;width:${W - fw - pad * 2 - 4 * u}px;display:flex;flex-direction:column;gap:${1.8 * u}px}`
    : `.copy{position:absolute;left:${pad}px;right:${pad}px;top:${below}px;bottom:${pad}px;display:flex;flex-direction:column;gap:${(tall ? 2.4 : 1.6) * u}px}`}
.mk{position:absolute;left:${pad}px;top:${pad}px}
.tag{position:absolute;right:${Math.max(pad * 0.5, W - fx - fw - 14 * u)}px;top:${fy + 7 * u}px}`; // sticks out past the print's edge, so it never hides much of the photo
    const pmark = sq ? '' : `<div class="mk">${mark(false)}</div>`;
    body = `${pmark}<div class="pol" data-box="photo"><div class="in">${img('cover', focus)}</div>${d.caption ? `<div class="capn"><span data-fit data-min=".5">${esc(d.caption)}</span></div>` : ''}<div class="tape"></div></div>${tag()}<div class="copy">${sq ? mark(false) : ''}${head()}${tall || a4 || sq ? sub : ''}${act}</div>`;
  } else if (layout === 'poster') {
    // a tall photo full-bleed; the words in a solid block in its calm top, the button in a solid bar near the foot
    const blockH = Math.round(H * 0.3);
    css = `.ph{position:absolute;inset:0;overflow:hidden}
.blk{position:absolute;left:0;top:0;width:${W - 12 * u}px;max-height:${blockH}px;background:${bg};padding:${pad}px ${pad}px ${3.4 * u}px;display:flex;flex-direction:column;gap:${1.8 * u}px}
.blk .h1{height:${blockH - 22 * u}px;flex:none}
.bot{position:absolute;left:${pad}px;right:${pad}px;bottom:${H * 0.115}px;display:flex;flex-direction:column;gap:${1.4 * u}px}
.bot .foot{background:${bg};align-self:flex-start;padding:${0.8 * u}px ${2 * u}px}
.tag{position:absolute;right:${pad}px;top:${blockH + 5 * u}px}`;
    body = `<div class="ph" data-box="photo" data-layer="under">${img('cover', focus)}</div><div class="blk" data-box="blk">${mark(false)}${head()}</div>${tag()}<div class="bot">${sub ? `<div class="subblk">${sub}</div>` : ''}${act}</div>`;
    css += `.subblk{background:${bg};padding:${1.6 * u}px ${2.4 * u}px;align-self:flex-start;max-width:100%}`;
  } else if (layout === 'index') {
    // a price list as big numbered rows: number in the accent, the name in the display face, the price on the right
    const items = (d.items ?? []).slice(0, a4 ? 14 : tall ? 12 : 8);
    const strip = photo && items.length <= (tall ? 9 : a4 ? 10 : 5);
    const sH = strip ? Math.round(H * (tall ? Math.min(0.36, Math.max(0.24, 0.44 - items.length * 0.02)) : a4 ? Math.min(0.3, Math.max(0.2, 0.38 - items.length * 0.016)) : 0.24)) : 0; // fewer rows, more photo
    css = `.ph{position:absolute;left:0;right:0;top:0;height:${sH}px;overflow:hidden;background:${photo?.cut ? pl.tint : bg}}
.ph .pic.contain{position:absolute;inset:${3 * u}px;width:calc(100% - ${6 * u}px);height:calc(100% - ${6 * u}px)}
.copy{position:absolute;left:${pad}px;right:${pad}px;top:${sH + (strip ? 4 * u : pad)}px;bottom:${pad}px;display:flex;flex-direction:column;gap:${1.8 * u}px}
.h1{flex:none;height:${(tall ? 16 : a4 ? 12 : sq ? 10 : 12) * u}px}
.rows{flex:1 1 auto;min-height:0;overflow:hidden;font-size:${(tall ? 6.2 : 5.2) * u}px;border-top:2px solid ${ink}}
.row{display:flex;align-items:baseline;gap:.5em;padding:.32em 0 .26em;border-bottom:1px solid ${line}}
.row em{font-style:normal;font-family:${T.label};font-weight:600;font-size:.46em;color:${accText};width:2.2em;flex:none;letter-spacing:.04em}
.row span{flex:1;min-width:0;font-family:${T.display};font-weight:${T.weight};${T.stretch ? `font-stretch:${T.stretch};` : ''}text-transform:uppercase;line-height:1;white-space:nowrap;overflow:hidden;text-overflow:clip}
.row b{font-family:${T.body};font-weight:700;font-size:.72em;white-space:nowrap}
.note{font-size:${3 * u}px;color:${muted};flex:none}`;
    const rows = items.map((it, i) => `<div class="row"><em>${String(i + 1).padStart(2, '0')}</em><span>${esc(it.name)}</span>${it.price ? `<b>${esc(money(it.price))}</b>` : ''}</div>`).join('');
    body = `${strip ? `<div class="ph" data-box="photo">${img(photo!.cut ? 'contain' : 'cover', focus)}</div>${mark(true)}` : ''}<div class="copy">${strip ? '' : mark(false)}${eyebrow}${h1()}<div class="rows" data-box="rows" data-list>${rows}</div>${d.note ? `<div class="note" data-fit>${esc(d.note)}</div>` : ''}${act}</div>`;
  } else {
    // type only: the words are the picture, on the accent or deep ground
    css = `.copy{position:absolute;left:${pad}px;right:${pad}px;top:${pad}px;bottom:${pad}px;display:flex;flex-direction:column;gap:${2.4 * u}px}
.h1{justify-content:flex-start}
.tag{position:static;align-self:flex-start;transform:rotate(-3deg);margin:${u}px 0}`;
    body = `<div class="copy">${mark(false)}<div class="sp"></div>${head()}${sub}${tag()}${act}</div>`;
  }

  const h1Max = (layout === 'type' ? (tall ? 24 : 19) : layout === 'stage' ? (tall ? 17 : 14) : layout === 'split' && !tall && !a4 ? 11 : layout === 'poster' ? 14 : tall ? 16 : sq ? 11 : a4 ? 12 : 13) * cap;
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?${T.fonts}&display=block" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden}
body{position:relative;background:${bg};color:${ink};font-family:${T.body};-webkit-font-smoothing:antialiased}
.pic{display:block;width:100%;height:100%}.pic.cover{object-fit:cover}.pic.contain{object-fit:contain}
.mark{display:flex;align-items:center;gap:${1.8 * u}px;max-width:${W - pad * 2 - 30 * u}px;flex:none;font-family:${T.body};font-weight:700;font-size:${3.3 * u}px;line-height:1.1}
.mark b{white-space:nowrap;overflow:hidden;font-weight:700;min-width:0}
.mark.chip{position:absolute;left:${pad}px;top:${pad}px;background:${bg};color:${ink};padding:${1.2 * u}px ${2.2 * u}px ${1.2 * u}px ${1.2 * u}px;border-radius:${T.radius}}
.mark.chip:not(:has(.logo)){padding-left:${2.2 * u}px}
.logo{flex:none;width:${8.4 * u}px;height:${8.4 * u}px;background:#fff;border-radius:${T.radius === '10px' ? 1.6 * u + 'px' : T.radius};display:flex;align-items:center;justify-content:center;overflow:hidden;box-shadow:0 0 0 1px rgba(0,0,0,.08)}
.logo img{max-width:88%;max-height:88%;object-fit:contain;display:block}
.eye{flex:none;font-family:${T.label};font-size:${2.7 * u}px;font-weight:600;letter-spacing:${T.track};text-transform:${T.labelCase};color:${accText};white-space:nowrap;overflow:hidden}
.eye span{display:block;overflow:hidden}
.h1{flex:1 1 auto;min-height:0;overflow:hidden;display:flex;align-items:flex-end;font-family:${T.display};font-weight:${T.weight};${T.stretch ? `font-stretch:${T.stretch};` : ''}text-transform:uppercase;line-height:${T.leading};letter-spacing:${d.style === 'studio' ? '-.01em' : '.005em'};font-size:${h1Max * u}px;overflow-wrap:normal;word-break:keep-all;hyphens:none}
.h1>div{width:100%}
.hd{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;justify-content:flex-end;gap:${1.6 * u}px}
.hd>.h1{flex:0 1 auto}
.h1 .acc{color:${accText}}
.sub{flex:none;font-size:${(tall ? 4.2 : 3.7) * u}px;line-height:1.28;font-weight:500;color:${muted};max-height:${(tall ? 4.2 : 3.7) * u * 1.28 * 2 + 2}px;overflow:hidden}
.tag{z-index:3;background:${tagBg};color:${tagInk};font-family:${T.display};font-weight:${T.weight};${T.stretch ? `font-stretch:${T.stretch};` : ''}font-size:${(tall ? 8.4 : 7) * u * cap}px;line-height:1;padding:${1.8 * u}px ${3 * u}px ${1.5 * u}px;transform:rotate(-3deg);box-shadow:${0.8 * u}px ${0.8 * u}px 0 ${groundKind === 'deep' ? '#000' : T.deep};max-width:${W * 0.62}px;border-radius:${T.radius}}
.tag span{display:block;white-space:nowrap;overflow:hidden}
.act{flex:none;display:flex;align-items:stretch;gap:${3 * u}px}
.cta{flex:1;min-width:0;display:flex;align-items:center;gap:${2.2 * u}px;background:${btnBg};color:${btnInk};border-radius:${T.radius};padding:${2.2 * u}px ${3.4 * u}px}
.cta svg{flex:none;width:${6.2 * u}px;height:${6.2 * u}px;fill:currentColor}
.ctat{min-width:0;flex:1;display:flex;flex-direction:column;gap:${0.5 * u}px}
.ctat i{display:block;font-style:normal;font-family:${T.label};font-weight:600;letter-spacing:${T.track};text-transform:uppercase;font-size:${2.6 * u}px;white-space:nowrap;overflow:hidden;opacity:.9}
.ctat b{display:block;font-family:${T.display};font-weight:${T.weight};${T.stretch ? `font-stretch:${T.stretch};` : ''}font-size:${(tall ? 6.6 : 5.6) * u}px;line-height:1;white-space:nowrap;overflow:hidden;letter-spacing:.01em}
.qr{flex:none;width:${22 * u}px;display:flex;flex-direction:column;align-items:center;gap:${u}px;font-family:${T.label};font-size:${2.1 * u}px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;text-align:center;color:${ink}}
.qr svg{width:${22 * u}px;height:${22 * u}px;background:#fff;padding:${1.6 * u}px;border-radius:${T.radius};display:block}
.foot{flex:none;font-size:${2.9 * u}px;font-weight:600;color:${muted};white-space:nowrap;overflow:hidden}
.foot i{font-style:normal;margin:0 .55em;color:${accText}}
.sp{flex:1}
${css}
</style></head><body class="L-${layout} S-${d.size}">${body}
<script>
(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((im) => im.complete ? 1 : new Promise((r) => { im.onload = im.onerror = r; })));
  // a one-line element is cut off only sideways (a display face's glyphs can poke above a line-height:1 box, which
  // Chrome counts as overflow, but nothing is hidden); a wrapping one also when its lines run past its height
  const over = (el, inner) => inner ? (inner.scrollWidth > el.clientWidth + 1 || inner.offsetHeight > el.clientHeight + 1)
    : getComputedStyle(el).whiteSpace === 'nowrap' || getComputedStyle(el.parentElement).whiteSpace === 'nowrap' ? el.scrollWidth > el.clientWidth + 1
    : (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + Math.max(2, parseFloat(getComputedStyle(el).fontSize) * 0.15));
  const fitAll = () => {
    for (const el of document.querySelectorAll('[data-fit]')) {
      const inner = el.classList.contains('h1') ? el.firstElementChild : null;
      let size = parseFloat(getComputedStyle(el).fontSize); const min = size * parseFloat(el.dataset.min || '.45'); let guard = 90;
      while (over(el, inner) && size > min && guard-- > 0) { size *= 0.96; el.style.fontSize = size + 'px'; }
    }
  };
  fitAll();
  // band: a short headline leaves room under the photo; the photo grows into most of it, the words move down with it
  if (document.body.classList.contains('L-band')) {
    const ph = document.querySelector('.ph'), copy = document.querySelector('.copy'), hd = copy && copy.querySelector('.hd, .h1');
    const first = hd && (hd.classList.contains('hd') ? hd.firstElementChild : hd.firstElementChild);
    const spare = first ? first.getBoundingClientRect().top - hd.getBoundingClientRect().top : 0;
    if (ph && copy && spare > 8) {
      const g = Math.round(spare * 0.85);
      ph.style.height = (ph.offsetHeight + g) + 'px';
      copy.style.top = (copy.offsetTop + g) + 'px';
      const tg = document.querySelector('.tag'); if (tg) tg.style.bottom = (parseFloat(getComputedStyle(tg).bottom) - g) + 'px';
    }
  }
  // split, side by side: a short headline left a hole above it in the column; it grows into the room instead, up to
  // 1.6x, and stops a step before a word runs past the column or the lines run past the space
  if (document.body.classList.contains('L-split') && document.querySelector('.col')) {
    const h = document.querySelector('.col .h1'), inner = h && h.firstElementChild;
    if (h && inner) {
      let s = parseFloat(getComputedStyle(h).fontSize); const max = s * 1.6; let g = 40;
      while (s < max && g-- > 0) { const n = s * 1.04; h.style.fontSize = n + 'px'; if (over(h, inner)) { h.style.fontSize = s + 'px'; break; } s = n; }
    }
    // still a hole under the name: the price leaves the photo's corner and stands in it, large
    const col = document.querySelector('.col'), tg = document.querySelector('.tag'), mk = col.firstElementChild, hd = col.querySelector('.hd, .h1');
    const firstLine = hd && hd.firstElementChild;
    const hole = mk && firstLine ? firstLine.getBoundingClientRect().top - mk.getBoundingClientRect().bottom : 0;
    if (tg && hole > innerHeight * 0.16) {
      // inside the headline group (which sits at the bottom) it stands just above the words; else under the name
      if (hd.classList.contains('hd')) hd.prepend(tg); else mk.after(tg);
      tg.style.position = 'static'; tg.style.alignSelf = 'flex-start'; tg.style.flex = 'none';
      tg.style.margin = hd.classList.contains('hd') ? '0 0 ' + (hole * 0.1) + 'px' : (hole * 0.12) + 'px 0 0';
      tg.style.maxWidth = '100%';
      let fs = parseFloat(getComputedStyle(tg).fontSize); const cap = fs * 1.7; let k = 30;
      const room = () => tg.scrollWidth <= col.clientWidth - 6 && !over(hd, hd.firstElementChild) && col.scrollHeight <= col.clientHeight + 1;
      while (fs < cap && k-- > 0) { const n = fs * 1.05; tg.style.fontSize = n + 'px'; if (!room()) { tg.style.fontSize = fs + 'px'; break; } fs = n; }
      if (!room()) { col.parentElement.appendChild(tg); tg.removeAttribute('style'); } // didn't fit after all: back on the photo
    }
  }
  // split, tall: the words on top leave room above the headline; the photo rises into most of it
  if (document.body.classList.contains('L-split') && document.querySelector('.top') && document.querySelector('.rule')) {
    const top = document.querySelector('.top'), hd = top.querySelector('.hd, .h1'), ph = document.querySelector('.ph'), rule = document.querySelector('.rule');
    const first = hd && hd.firstElementChild;
    const spare = first ? first.getBoundingClientRect().top - hd.getBoundingClientRect().top : 0;
    if (ph && spare > 8) {
      const g = Math.round(spare * 0.85);
      top.style.height = (top.offsetHeight - g) + 'px';
      rule.style.top = (rule.offsetTop - g) + 'px';
      ph.style.top = (ph.offsetTop - g) + 'px'; ph.style.height = (ph.offsetHeight + g) + 'px';
      const tg = document.querySelector('.tag'); if (tg) tg.style.top = (tg.offsetTop - g) + 'px';
    }
  }
  // the price list grows into spare room, up to 1.3x, and counts any rows it still can't show
  const rows = document.querySelector('[data-list]');
  if (rows) {
    let s = parseFloat(getComputedStyle(rows).fontSize); const max = s * 1.45; let g = 30;
    const wide0 = () => [...rows.querySelectorAll('.row span')].some((x) => x.scrollWidth > x.clientWidth + 1);
    while (s < max && g-- > 0) { rows.style.fontSize = (s * 1.04) + 'px'; if (rows.scrollHeight > rows.clientHeight + 1 || wide0()) { rows.style.fontSize = s + 'px'; break; } s *= 1.04; }
    const wide = () => [...rows.querySelectorAll('.row span')].some((x) => x.scrollWidth > x.clientWidth + 1);
    let g2 = 60; while ((rows.scrollHeight > rows.clientHeight + 1 || wide()) && g2-- > 0) { s *= 0.96; rows.style.fontSize = s + 'px'; if (s < 14) break; }
    // spare height becomes air between the rows (up to half a line each side), not a hole above the button
    const list = [...rows.querySelectorAll('.row')], spare = list.length ? rows.getBoundingClientRect().bottom - list[list.length - 1].getBoundingClientRect().bottom - 2 : 0;
    if (spare > 4 && list.length) { const add = Math.min(spare / list.length / 2, s * 0.5); for (const r of list) { const cs = getComputedStyle(r); r.style.paddingTop = (parseFloat(cs.paddingTop) + add) + 'px'; r.style.paddingBottom = (parseFloat(cs.paddingBottom) + add) + 'px'; } }
  }
  fitAll();
  // measure: anything still cut off, overlapping or off the canvas
  const note = { overflow: [], overlaps: [], out: [], hidden: 0 };
  for (const el of document.querySelectorAll('[data-fit]')) {
    const inner = el.classList.contains('h1') ? el.firstElementChild : null;
    if (over(el, inner)) note.overflow.push((el.closest('[data-box]')?.dataset.box || el.className || el.tagName) + ': ' + el.textContent.trim().slice(0, 40));
  }
  for (const s of document.querySelectorAll('.row span')) if (s.scrollWidth > s.clientWidth + 1) note.overflow.push('price list item cut off: ' + s.textContent.slice(0, 40));
  if (rows) { const b = rows.getBoundingClientRect().bottom; note.hidden = [...rows.querySelectorAll('.row')].filter((r) => r.getBoundingClientRect().bottom > b + 1).length; }
  const boxes = [...document.querySelectorAll('[data-box]')].map((el) => ({ el, name: el.dataset.box, layer: el.dataset.layer || '', r: el.getBoundingClientRect() })).filter((b) => b.r.width > 0 && b.r.height > 0);
  const W = ${W}, H = ${H};
  for (const b of boxes) if (b.r.left < -2 || b.r.top < -2 || b.r.right > W + 2 || b.r.bottom > H + 2) if (b.name !== 'photo' && b.name !== 'blk') note.out.push(b.name);
  const text = (b) => b.name !== 'photo' && b.name !== 'blk';
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    if (a.layer === 'under' || b.layer === 'under') continue; // the full-bleed photo under the blocks
    if ((a.name === 'photo' && b.name === 'mark') || (b.name === 'photo' && a.name === 'mark')) continue; // the name chip sits on the photo by design
    if ((a.name === 'tag' && b.name === 'photo') || (b.name === 'tag' && a.name === 'photo')) continue; // so does the price tag's corner
    if (!text(a) && !text(b)) continue;
    const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (x > 4 && y > 4) note.overlaps.push(a.name + ' overlaps ' + b.name);
  }
  window.POSTER_NOTE = note;
  window.POSTER_READY = true;
})();
</script></body></html>`;
}

/** The layout check as notes in the reviewer's words (the shared gate treats them as severe). */
export function layoutNotes(n: KitNote | null | undefined): string[] {
  if (!n) return [];
  return [
    ...n.overflow.map((x) => `text cut off (${x})`),
    ...n.overlaps.map((x) => `text overlap: ${x}`),
    ...n.out.map((x) => `${x} cut off by the edge of the design`),
    ...(n.hidden ? [`${n.hidden} price list item${n.hidden === 1 ? '' : 's'} cut off at the bottom`] : []),
  ];
}
