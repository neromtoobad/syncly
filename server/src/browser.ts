// Headless Chrome on our own server (free per job): screenshots of the sites the team builds, and
// frame-exact renders of motion reels. On Railway it's Debian's chromium (CHROME_PATH); on a Mac it
// finds Google Chrome. Frames are pure functions of the frame index, so workers render slices in
// parallel and ffmpeg joins them losslessly (the same approach as the ui-motion-reel skill).
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { FFMPEG } from './media.ts';
import { publicUrl } from './net.ts';

function chromePath(): string {
  const cache = join(homedir(), '.cache/puppeteer/chrome-headless-shell');
  const shell = existsSync(cache) ? readdirSync(cache).map((d) => join(cache, d, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell')).find(existsSync) : undefined;
  const p = process.env.CHROME_PATH || [
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome-stable', '/usr/bin/google-chrome',
    shell, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((x) => x && existsSync(x));
  if (!p) throw new Error('no Chrome found for rendering (set CHROME_PATH)');
  return p;
}

// Chrome renders pages that customers, their websites and our own LLM-written scenes shape, so it gets none of our
// secrets (a clean environment, not the server's) and every page is fenced in by guard() below.
const CHROME_ENV = Object.fromEntries(['PATH', 'HOME', 'LANG', 'TZ', 'TMPDIR', 'FONTCONFIG_PATH', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME'].filter((k) => process.env[k]).map((k) => [k, process.env[k]!]));

export async function launch(): Promise<Browser> {
  return puppeteer.launch({
    executablePath: chromePath(), headless: true, env: CHROME_ENV,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--force-color-profile=srgb', '--font-render-hinting=none', '--autoplay-policy=no-user-gesture-required'],
  });
}

/** What a page may load. Local files only from inside `roots` (the page's own folder), never the rest of the disk;
 *  on the network, either public addresses only ('web') or just Google Fonts ('fonts', for LLM-written scenes,
 *  which have no reason to call anywhere). Popups are closed. */
type Fence = { roots?: string[]; net: 'web' | 'fonts' };
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
async function allowed(u: string, f: Fence): Promise<boolean> {
  if (/^(data|blob|about):/i.test(u)) return true;
  if (/^file:/i.test(u)) {
    let p: string;
    try { p = resolve(decodeURIComponent(new URL(u).pathname)); } catch { return false; }
    return (f.roots ?? []).some((r) => p === r || p.startsWith(r.endsWith('/') ? r : `${r}/`));
  }
  if (f.net === 'fonts') { try { return FONT_HOSTS.has(new URL(u).hostname); } catch { return false; } }
  return publicUrl(u);
}
async function guard(page: Page, f: Fence): Promise<Page> {
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    if (req.isInterceptResolutionHandled()) return;
    allowed(req.url(), f).then((ok) => (ok ? req.continue() : req.abort('blockedbyclient')), () => req.abort('blockedbyclient')).catch(() => undefined);
  });
  page.on('popup', (p) => { p?.close().catch(() => undefined); });
  return page;
}
const fileRoots = (target: string) => (/^https?:/i.test(target) ? [] : [dirname(resolve(target.replace(/^file:\/\//i, '')))]);

/** Screenshots of a page (a URL or a local file) at the given viewports. */
export async function screenshots(target: string, views: { name: string; width: number; height: number; full?: boolean }[]): Promise<{ name: string; png: Buffer }[]> {
  const browser = await launch();
  try {
    const page = await guard(await browser.newPage(), { roots: fileRoots(target), net: 'web' });
    const out: { name: string; png: Buffer }[] = [];
    for (const v of views) {
      await page.setViewport({ width: v.width, height: v.height, deviceScaleFactor: 1 });
      // A slow font or image must not cost the screenshot: wait for the load, then settle briefly.
      await page.goto(target.startsWith('http') || target.startsWith('file:') ? target : `file://${target}`, { waitUntil: 'load', timeout: 45_000 }).catch(() => undefined);
      await page.waitForNetworkIdle({ idleTime: 500, timeout: 8000 }).catch(() => undefined);
      // A one-shot capture never scrolls, so show everything that reveals on scroll; in a full-page
      // shot, fixed bars would be painted mid-page, so hide them there.
      await page.evaluate(async (full) => {
        document.querySelectorAll('.rv').forEach((e) => e.classList.add('in'));
        // scroll through like a visitor so lazy images and maps load, then wait for every image
        for (let y = 0; y < document.body.scrollHeight; y += Math.round(innerHeight * 0.8)) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
        scrollTo(0, 0);
        const imgs = [...document.images] as HTMLImageElement[];
        imgs.forEach((i) => { i.loading = 'eager'; });
        await Promise.all(imgs.map((i) => (i.complete && i.naturalWidth ? null : new Promise((r) => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); setTimeout(r, 5000); }))));
        if (full) { const st = document.createElement('style'); st.textContent = '.bar,.float-wa{display:none!important}*{animation:none!important;transition:none!important}'; document.head.appendChild(st); }
      }, !!v.full).catch(() => undefined);
      const png = v.full ? await page.screenshot({ type: 'png', fullPage: true, captureBeyondViewport: true }).catch(() => page.screenshot({ type: 'png' })) : await page.screenshot({ type: 'png' });
      out.push({ name: v.name, png: Buffer.from(png) });
    }
    return out;
  } finally { await browser.close(); }
}

type Scene = { browser: Browser; page: Page; total: number; fps: number; errors: string[] };
async function openScene(file: string, size: [number, number]): Promise<Scene> {
  const browser = await launch();
  const page = await guard(await browser.newPage(), { roots: [dirname(resolve(file))], net: 'fonts' });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String((e as Error).message ?? e)));
  await page.setViewport({ width: size[0], height: size[1], deviceScaleFactor: 1 });
  await page.goto(`file://${file}`, { waitUntil: 'networkidle0', timeout: 60_000 });
  await page.evaluate(() => (window as any).READY);
  const info = await page.evaluate(() => ({ total: (window as any).TOTAL_FRAMES, fps: (window as any).FPS || 60 }));
  return { browser, page, errors, ...info };
}

/** Stills of a reel scene at the given times (seconds), plus any page errors. */
export async function reelStills(file: string, size: [number, number], times: number[] | 'states'): Promise<{ stills: { t: number; png: Buffer }[]; errors: string[]; total: number; fps: number }> {
  const s = await openScene(file, size);
  try {
    const stills = [];
    // 'states': one still in the middle of each state, where its content is at rest.
    // __starts holds the start of every state after the first, in seconds.
    const cuts: number[] = times === 'states' ? [0, ...(await s.page.evaluate(() => (window as any).__starts ?? [])), s.total / s.fps] : [];
    // a scene that knows when its content has settled says so (__rest); otherwise the middle of the state
    const rest: number[] | undefined = times === 'states' ? await s.page.evaluate(() => (window as any).__rest) : undefined;
    const at = times === 'states' ? rest ?? cuts.slice(0, -1).map((a, i) => (a + cuts[i + 1]) / 2) : times;
    for (const t of at) {
      await s.page.evaluate((n) => (window as any).renderFrame(n), Math.min(s.total - 1, Math.round(t * s.fps)));
      stills.push({ t, png: Buffer.from(await s.page.screenshot({ type: 'png' })) });
    }
    return { stills, errors: s.errors, total: s.total, fps: s.fps };
  } finally { await s.browser.close(); }
}

/** The reel's own score (Web Audio, rendered offline in the page), as WAV. */
export async function reelAudio(file: string, size: [number, number], override?: Record<string, unknown>): Promise<Buffer | undefined> {
  const s = await openScene(file, size);
  try {
    const res = await s.page.evaluate((o) => { if (o) (window as any).SCORE_OVERRIDE = o; return (window as any).renderAudio?.(); }, override ?? null);
    return res?.wav ? Buffer.from(res.wav, 'base64') : undefined;
  } finally { await s.browser.close(); }
}

/** What a promo page says about its own sound: every visible action's cue (seconds), the payoff frame the music's
 *  lift should land on, and its transition family. */
export async function reelCues(file: string, size: [number, number]): Promise<{ cues: { t: number; kind: string; v?: number }[]; payoff?: number; family?: string; seconds: number }> {
  const s = await openScene(file, size);
  try {
    const r = await s.page.evaluate(() => ({ cues: (window as any).__cues ?? [], payoff: (window as any).__payoff, family: (window as any).__family }));
    return { ...r, seconds: s.total / s.fps };
  } finally { await s.browser.close(); }
}

/** Render every frame to an MP4 (H.264, yuv420p), with the score muxed in and loudness-normalised (or, with
 *  `levelled`, kept as it is: the promo mix is levelled linearly before it gets here). */
export async function renderReel(file: string, size: [number, number], out: string, opts: { workers?: number; audio?: Buffer; levelled?: boolean; onProgress?: (done: number, total: number) => void } = {}): Promise<{ frames: number; fps: number; errors: string[] }> {
  const probe = await openScene(file, size);
  const { total, fps } = probe;
  await probe.browser.close();
  const workers = Math.max(1, Math.min(opts.workers ?? 2, 4));
  const span = Math.ceil(total / workers);
  const segs: string[] = [], errors: string[] = [];
  let done = 0;
  await Promise.all(Array.from({ length: workers }, async (_, w) => {
    const a = w * span, b = Math.min(total, a + span);
    if (a >= b) return;
    const seg = `${out}.seg${w}.mp4`;
    segs[w] = seg;
    const s = await openScene(file, size);
    const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(fps), '-g', String(fps * 2), seg], { stdio: ['pipe', 'ignore', 'pipe'] });
    try {
      for (let f = a; f < b; f++) {
        await s.page.evaluate((n) => (window as any).renderFrame(n), f);
        const png = await s.page.screenshot({ type: 'png', optimizeForSpeed: true });
        if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
        if (++done % 60 === 0) opts.onProgress?.(done, total);
      }
    } finally {
      ff.stdin.end();
      await new Promise((r) => ff.on('close', r));
      errors.push(...s.errors);
      await s.browser.close();
    }
  }));
  const list = `${out}.segs.txt`;
  writeFileSync(list, segs.filter(Boolean).map((s) => `file '${s}'`).join('\n'));
  const wav = opts.audio ? `${out}.score.wav` : undefined;
  if (wav) writeFileSync(wav, opts.audio!);
  const args = ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list];
  if (wav) args.push('-i', wav, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', ...(opts.levelled ? [] : ['-af', 'loudnorm=I=-16:TP=-1.5:LRA=11']), '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest');
  else args.push('-c', 'copy');
  args.push('-movflags', '+faststart', out);
  const code = await new Promise<number>((r) => spawn(FFMPEG, args, { stdio: 'ignore' }).on('close', (c) => r(c ?? 1)));
  for (const s of segs) if (s) rmSync(s, { force: true });
  rmSync(list, { force: true });
  if (wav) rmSync(wav, { force: true });
  if (code !== 0 || !existsSync(out)) throw new Error('ffmpeg could not join the rendered segments');
  return { frames: total, fps, errors };
}

/** An HTML snippet rendered to a PNG (transparent where the page has no background): overlays, end cards. */
export async function htmlToPng(html: string, width: number, height: number): Promise<Buffer> {
  const browser = await launch();
  try {
    const page = await guard(await browser.newPage(), { net: 'web' });
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 30_000 }).catch(() => undefined);
    await page.evaluate(() => (document as any).fonts?.ready);
    return Buffer.from(await page.screenshot({ type: 'png', omitBackground: true }));
  } finally { await browser.close(); }
}

/** Any image Chromium can show (WebP with extras, AVIF, GIF, SVG...) redrawn as a PNG, for the picture steps
 *  when the bundled ffmpeg can't decode the original. Throws if the browser can't read it either. */
export async function imageToPng(buf: Buffer): Promise<Buffer> {
  const browser = await launch();
  try {
    const page = await guard(await browser.newPage(), { net: 'web' });
    const b64 = await page.evaluate(async (src: string) => {
      const im = new Image();
      im.src = src;
      await im.decode();
      const c = document.createElement('canvas');
      c.width = im.naturalWidth; c.height = im.naturalHeight;
      c.getContext('2d')!.drawImage(im, 0, 0);
      return c.toDataURL('image/png').split(',')[1];
    }, `data:${/^\s*(<\?xml|<svg)/i.test(buf.subarray(0, 256).toString('latin1')) ? 'image/svg+xml' : 'image/png'};base64,${buf.toString('base64')}`);
    return Buffer.from(b64, 'base64');
  } finally { await browser.close(); }
}

/** A multi-page A4 document (each page a `.page` element 210×297 mm) to PDF, plus a PNG of the first page for the
 *  report screen. `overflow` lists the pages whose content runs past the bottom, so the caller can tighten them. */
export async function htmlToPdf(html: string): Promise<{ pdf: Buffer; pages: Buffer[]; overflow: number[] }> {
  const browser = await launch();
  try {
    const page = await guard(await browser.newPage(), { net: 'web' });
    await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 2 });
    await page.setContent(html, { waitUntil: 'load', timeout: 30_000 }).catch(() => undefined);
    await page.evaluate(() => (document as any).fonts?.ready);
    const overflow: number[] = await page.evaluate(() => [...document.querySelectorAll('.page')].map((p, i) => ((p as HTMLElement).scrollHeight > (p as HTMLElement).clientHeight + 1 ? i + 1 : 0)).filter(Boolean));
    const pdf = Buffer.from(await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } }));
    const n: number = await page.evaluate(() => document.querySelectorAll('.page').length);
    const pages: Buffer[] = [];
    for (let i = 0; i < Math.max(1, n); i++) pages.push(Buffer.from(await page.screenshot({ type: 'png', clip: { x: 0, y: i * 1123, width: 794, height: 1123 }, captureBeyondViewport: true })));
    return { pdf, pages, overflow };
  } finally { await browser.close(); }
}

/** A poster page (site/poster.ts) to a print PDF at its exact size, or a PNG at `scale`× for sharing. */
export async function renderPoster(html: string, w: number, h: number, kind: 'pdf' | 'png', scale = 2): Promise<Buffer> {
  const browser = await launch();
  try {
    const page = await guard(await browser.newPage(), { net: 'web' });
    await page.setViewport({ width: w, height: h, deviceScaleFactor: kind === 'png' ? scale : 1 });
    await page.setContent(html, { waitUntil: 'load', timeout: 30_000 }).catch(() => undefined);
    await page.waitForFunction('window.POSTER_READY === true', { timeout: 10_000 }).catch(() => undefined);
    if (kind === 'pdf') return Buffer.from(await page.pdf({ width: `${w}px`, height: `${h}px`, printBackground: true, pageRanges: '1' }));
    return Buffer.from(await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: w, height: h } }));
  } finally { await browser.close(); }
}

/** The big pictures on a business's own site (product shots, banners), largest first, for its ads. Only public
 *  http(s) pages and images; icons, logos of payment providers and tiny images are skipped. */
export async function siteImages(url: string, max = 8): Promise<{ src: string; alt: string; w: number; h: number }[]> {
  if (!/^https?:\/\//i.test(url) || !(await publicUrl(url))) return [];
  const browser = await launch();
  try {
    // every request the page makes (redirects, its own scripts) is checked too, not just the first URL
    const page = await guard(await browser.newPage(), { net: 'web' });
    await page.setViewport({ width: 1366, height: 900 });
    await page.goto(url, { waitUntil: 'load', timeout: 30_000 }).catch(() => undefined);
    await page.waitForNetworkIdle({ idleTime: 600, timeout: 8000 }).catch(() => undefined);
    const found: { src: string; alt: string; w: number; h: number }[] = await page.evaluate(async () => {
      for (let y = 0; y < Math.min(document.body.scrollHeight, 9000); y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 150)); }
      const out: { src: string; alt: string; w: number; h: number }[] = [];
      for (const i of [...document.images]) if (i.naturalWidth >= 320 && i.naturalHeight >= 240) out.push({ src: i.currentSrc || i.src, alt: (i.alt || i.title || '').slice(0, 80), w: i.naturalWidth, h: i.naturalHeight });
      return out;
    }).catch(() => []);
    const seen = new Set<string>();
    return found
      .filter((x) => /^https?:\/\//.test(x.src) && !/logo|icon|sprite|avatar|badge|visa|mastercard|paystack|flutterwave/i.test(x.src + x.alt))
      .filter((x) => (seen.has(x.src) ? false : (seen.add(x.src), true)))
      .sort((a, b) => b.w * b.h - a.w * a.h)
      .slice(0, max);
  } finally { await browser.close(); }
}


/** Several poster-style pages (each says POSTER_READY when laid out) rendered in one browser: PNG at `scale`× or PDF. */
export async function renderPages(pages: { html: string; w: number; h: number; kind: 'png' | 'pdf'; scale?: number }[], notes?: unknown[]): Promise<Buffer[]> {
  const browser = await launch();
  try {
    const out: Buffer[] = [];
    for (const p of pages) {
      const page = await guard(await browser.newPage(), { net: 'web' });
      await page.setViewport({ width: p.w, height: p.h, deviceScaleFactor: p.kind === 'png' ? p.scale ?? 1 : 1 });
      await page.setContent(p.html, { waitUntil: 'load', timeout: 30_000 }).catch(() => undefined);
      await page.waitForFunction('window.POSTER_READY === true', { timeout: 15_000 }).catch(() => undefined);
      notes?.push(await page.evaluate('window.POSTER_NOTE ?? null').catch(() => null)); // what the page reports about its own layout
      out.push(Buffer.from(p.kind === 'pdf'
        ? await page.pdf({ width: `${p.w}px`, height: `${p.h}px`, printBackground: true, pageRanges: '1' })
        : await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: p.w, height: p.h } })));
      await page.close();
    }
    return out;
  } finally { await browser.close(); }
}

/** What a business's own website says about its brand: the logo file, the theme colour, the site's name, and the
 *  WhatsApp and phone links on the page. Public pages only, fenced like every page here. */
export async function siteBrand(url: string): Promise<{ name?: string; logo?: string; themeColour?: string; whatsapp?: string; phone?: string } | undefined> {
  if (!/^https?:\/\//i.test(url) || !(await publicUrl(url))) return undefined;
  const browser = await launch();
  try {
    const page = await guard(await browser.newPage(), { net: 'web' });
    await page.setViewport({ width: 1366, height: 900 });
    await page.goto(url, { waitUntil: 'load', timeout: 30_000 }).catch(() => undefined);
    await page.waitForNetworkIdle({ idleTime: 500, timeout: 6000 }).catch(() => undefined);
    return await page.evaluate(() => {
      const abs = (u?: string | null) => { try { return u ? new URL(u, location.href).href : undefined; } catch { return undefined; } };
      const meta = (sel: string) => document.querySelector<HTMLMetaElement>(sel)?.content || undefined;
      // the logo: an image that says it is one (in the header first), then the large app icons
      const imgs = [...document.querySelectorAll<HTMLImageElement>('header img, nav img, img')].filter((i) => /logo/i.test(`${i.src} ${i.alt} ${i.className} ${i.id} ${i.closest('[class*="logo" i],[id*="logo" i]') ? 'logo' : ''}`) && (i.naturalWidth || i.width) >= 48);
      const icons = [...document.querySelectorAll<HTMLLinkElement>('link[rel~="apple-touch-icon"], link[rel~="icon"]')].map((l) => ({ href: l.href, size: parseInt(l.sizes?.value ?? '0') || (/apple/.test(l.rel) ? 180 : 32) })).filter((x) => x.size >= 96).sort((a, b) => b.size - a.size);
      const logo = abs(imgs[0]?.currentSrc || imgs[0]?.src) ?? icons[0]?.href;
      const links = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].map((a) => a.href);
      const wa = links.find((h) => /wa\.me\/|api\.whatsapp\.com\/send/i.test(h));
      const tel = links.find((h) => h.startsWith('tel:'));
      return {
        name: meta('meta[property="og:site_name"]') ?? (document.title.split(/[|–—-]/)[0].trim() || undefined),
        logo: logo && !/\.svg(\?|$)/i.test(logo) ? logo : icons[0]?.href,
        themeColour: meta('meta[name="theme-color"]'),
        whatsapp: wa ? (wa.match(/wa\.me\/(\d+)/)?.[1] ?? new URL(wa).searchParams.get('phone') ?? undefined) : undefined,
        phone: tel ? decodeURIComponent(tel.slice(4)) : undefined,
      };
    }).catch(() => undefined);
  } finally { await browser.close(); }
}
