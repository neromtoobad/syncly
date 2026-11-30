// Licensed background music and sound effects for Motion Ad and the Ad Campaign videos, all from Mixkit (mixkit.co).
// Music is under the Mixkit Stock Music Free License and sounds under the Mixkit Sound Effects Free License: free for
// commercial use on the web and social media, including online ads, with no attribution and no Content ID
// registration; not for TV or radio broadcast, CDs, DVDs or video games, and not to be remixed into a music-only track
// or registered with a rights service. We don't keep the files in the repo (that would be handing them out on their
// own): the server fetches a file from Mixkit the first time it's needed and caches it privately.
//
// How a promo is scored (the owner's house rules, video-creative-draft §4 and music-library/LIBRARY.md):
// - every track was measured with src/beats.ts (tempo from the kicks, where it reaches full strength); on first use
//   the track's lifts (drops, the drums coming in) are measured too and kept next to the file;
// - the track starts at `lift − payoff`, so its biggest lift lands on the ad's payoff frame (the logo hit), and every
//   scene is cut on its beat; it's trimmed with atrim inside the filtergraph and never time-stretched; one take;
// - every visible action has a real sound on its exact frame (the page's __cues), with pitch and level scattered so
//   repeats don't sound copied, and the music dips a few dB under the logo hit;
// - the mix is levelled with one linear gain to about −15 LUFS, true peak at or under −1.5 dBTP (a gentle limiter
//   only when the peaks wouldn't allow it), measured, then re-measured on the result.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { DATA_DIR } from './config.ts';
import { FFMPEG, download } from './media.ts';
import { analyse, lifts } from './beats.ts';

const run = promisify(execFile);
export type Track = { id: number; title: string; author: string; bpm: number; start: number; mood: string };
export const MUSIC_LICENSE = 'Mixkit Stock Music Free License (mixkit.co/license): free for web and social media use, including online ads; not for TV or radio broadcast.';

export const TRACKS: Track[] = [
  { id: 1077, title: 'Sounds Good', author: 'Michael Ramir C.', bpm: 120.1, start: 0.849, mood: 'funk playful confident lively fun' },
  { id: 1084, title: "Let's Play Africa", author: 'Michael Ramir C.', bpm: 114.8, start: 0.012, mood: 'african warm playful food festive happy' },
  { id: 1140, title: 'Funkee Monkeee', author: 'Michael Ramir C.', bpm: 120.1, start: 8.059, mood: 'funk playful fun lively young' },
  { id: 1167, title: 'Close Up', author: 'Michael Ramir C.', bpm: 105.3, start: 0.064, mood: 'corporate clean calm professional modern' },
  { id: 130, title: 'Tech House vibes', author: 'Alejandro Magaña (A. M.)', bpm: 122.8, start: 15.682, mood: 'modern tech energetic night power' },
  { id: 175, title: 'Digital Clouds', author: 'Alejandro Magaña (A. M.)', bpm: 129.2, start: 0.203, mood: 'calm tech modern premium clean' },
  { id: 33, title: 'Motivating Mornings', author: 'Ahjay Stelino', bpm: 120.5, start: 13.259, mood: 'bright fresh hopeful friendly warm' },
  { id: 34, title: 'Raising Me Higher', author: 'Ahjay Stelino', bpm: 110, start: 2.738, mood: 'hopeful inspiring warm friendly' },
  { id: 371, title: 'Cat Walk', author: 'Arulo', bpm: 129.3, start: 17.732, mood: 'fashion beauty cool premium elegant' },
  { id: 474, title: 'What About Action?', author: 'Diego Nava', bpm: 120.5, start: 17.18, mood: 'energetic bold sports power fast' },
  { id: 5, title: 'Feeling Happy', author: 'Ahjay Stelino', bpm: 107.4, start: 0.588, mood: 'happy warm playful food cheer' },
  { id: 51, title: 'Sports Highlights', author: 'Ahjay Stelino', bpm: 125.7, start: 0.052, mood: 'energetic sports bold fitness fast' },
  { id: 623, title: 'Deep Urban', author: 'Eugenio Mininni', bpm: 123.3, start: 16.111, mood: 'cool premium urban modern night' },
  { id: 738, title: 'Hip Hop 02', author: 'Lily J', bpm: 97.4, start: 1.68, mood: 'street young bold fashion cool' },
  { id: 872, title: 'Gimme that Groove!', author: 'Michael Ramir C.', bpm: 112.3, start: 8.659, mood: 'funk playful lively food festive' },
  // from music-library/catalog.json (measured there with beats.ts); no novelty, horror or sound-effect tracks, and none
  // the owner has used in his own films
  { id: 181, title: 'Pop', author: 'Andrew Ev', bpm: 123, start: 0.055, mood: 'bright confident modern fresh energetic' },
  { id: 931, title: 'On a Breezy Day', author: 'Michael Ramir C.', bpm: 125.8, start: 15.338, mood: 'confident bright fresh happy friendly' },
  { id: 1141, title: 'Funky Triplets', author: 'Michael Ramir C.', bpm: 99.6, start: 8.686, mood: 'relaxed warm calm food friendly' },
  { id: 849, title: 'Light it Up Boy', author: 'Michael Ramir C.', bpm: 119.6, start: 1.862, mood: 'lively playful warm festive party food' },
  { id: 282, title: 'Sweet September', author: 'Arulo', bpm: 101.3, start: 14.203, mood: 'calm relaxed premium elegant soft beauty' },
  { id: 158, title: 'Happy Times', author: 'Alejandro Magaña (A. M.)', bpm: 120.1, start: 0.067, mood: 'happy hopeful bright warm friendly' },
  { id: 1085, title: "I'm All Heart", author: 'Michael Ramir C.', bpm: 120.1, start: 12.832, mood: 'energetic bold power sports' },
  { id: 1183, title: 'Karma', author: 'Michael Ramir C.', bpm: 128.7, start: 13.998, mood: 'confident bold fashion night powerful' },
  { id: 777, title: 'A Game', author: 'Michael Ramir C', bpm: 128.8, start: 0.489, mood: 'energetic sports fitness fast bold' },
  { id: 729, title: 'Pop Track 03', author: 'Lily J', bpm: 109.6, start: 4.719, mood: 'playful positive friendly clean professional' },
  { id: 1001, title: 'I Do!', author: 'Michael Ramir C.', bpm: 128.7, start: 36.118, mood: 'uplifting confident events wedding celebration' },
];

const DIR = () => { const d = join(DATA_DIR, 'music'); mkdirSync(d, { recursive: true }); return d; };
const url = (t: Track) => `https://assets.mixkit.co/music/${t.id}/${t.id}.mp3`;
export const trackPage = (t: Track) => `https://mixkit.co/free-stock-music/?q=${encodeURIComponent(t.title)}`;

/** The track's file, fetched from Mixkit once and kept in the private data volume. */
export async function trackFile(t: Track): Promise<string> {
  const f = join(DIR(), `${t.id}.mp3`);
  if (existsSync(f)) return f;
  const buf = await download(url(t), 20);
  if (buf.length < 200_000) throw new Error(`the track ${t.title} came back too small`);
  writeFileSync(f, buf);
  return f;
}

/** The beat grid of the part of the track an ad uses: its tempo there and the exact downbeat to start on. Measured
 *  on that stretch itself (kick-weighted, 11 ms resolution) the first time, then kept next to the file. */
export async function trackGrid(t: Track): Promise<{ bpm: number; start: number }> {
  const f = join(DIR(), `${t.id}.grid.json`);
  try { if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8')); } catch { /* measure again */ }
  const file = await trackFile(t);
  const from = Math.max(0, t.start - 0.25);
  const a = analyse(file, { from, seconds: 40 });
  const bpm = Math.abs(a.bpm / t.bpm - 1) < 0.06 ? a.bpm : t.bpm; // a stray reading (half or double time) keeps the measured tempo
  const g = { bpm, start: Math.round((from + a.firstBeat) * 1000) / 1000 };
  writeFileSync(f, JSON.stringify(g));
  return g;
}

/** The track's lifts (drops), strongest first, and its length: measured once, kept next to the file. */
export async function trackLifts(t: Track): Promise<{ dur: number; lifts: { t: number; ratio: number }[] }> {
  const f = join(DIR(), `${t.id}.lifts.json`);
  try { if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8')); } catch { /* measure again */ }
  const file = await trackFile(t);
  const a = analyse(file);
  const bpm = Math.abs(a.bpm / t.bpm - 1) < 0.06 ? a.bpm : t.bpm;
  const { stdout } = await run(FFMPEG, ['-hide_banner', '-i', file, '-f', 'null', '-'], { maxBuffer: 1 << 24 }).catch((e) => ({ stdout: String(e?.stderr ?? '') }));
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(stdout) ?? /time=(\d+):(\d+):([\d.]+)/.exec(stdout);
  const dur = m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 90;
  const g = { dur, lifts: lifts(file, { bpm, firstBeat: a.firstBeat }) };
  writeFileSync(f, JSON.stringify(g));
  return g;
}

/** Where to start the track so its strongest usable lift lands on `payoff` seconds into the ad (and the ad still ends
 *  inside the track). Without a usable lift, from its first full-strength downbeat, as before. */
export async function aimTrack(t: Track, seconds: number, payoff?: number): Promise<{ offset: number; lift?: number }> {
  const grid = await trackGrid(t);
  if (payoff == null) return { offset: grid.start };
  const { dur, lifts: L } = await trackLifts(t).catch(() => ({ dur: 0, lifts: [] as { t: number; ratio: number }[] }));
  const ok = L.filter((l) => l.t - payoff >= 0 && l.t - payoff + seconds <= dur - 0.5);
  if (!ok.length) return { offset: grid.start };
  const best = ok.reduce((a, b) => (b.ratio > a.ratio * 1.25 || (b.ratio > a.ratio / 1.25 && b.t < a.t) ? b : a)); // strongest, earlier when close
  return { offset: Math.round((best.t - payoff) * 1000) / 1000, lift: best.t };
}

/** A track for this ad: suited to the mood when one fits, never one of the last five used. `tempo` limits the
 *  choice to tracks within 1.5% of it (for engines with a fixed beat, which can't stretch the music). */
export function pickTrack(mood = '', tempo?: number): Track {
  const f = join(DIR(), 'recent.json');
  let recent: number[] = [];
  try { if (existsSync(f)) recent = JSON.parse(readFileSync(f, 'utf8')); } catch { /* start fresh */ }
  let pool = TRACKS.filter((t) => !tempo || Math.abs(t.bpm / tempo - 1) <= 0.015);
  const fresh = pool.filter((t) => !recent.slice(-5).includes(t.id));
  if (fresh.length) pool = fresh;
  const words = mood.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2);
  const weighted = pool.flatMap((t) => { const hits = words.filter((w) => t.mood.includes(w)).length; return Array(1 + hits * 2).fill(t); });
  const t = weighted[Math.floor(Math.random() * weighted.length)];
  try { writeFileSync(f, JSON.stringify([...recent, t.id].slice(-12))); } catch { /* not remembering is fine */ }
  return t;
}

// ---------- sound effects: Mixkit takes per action, with a synthesised stand-in when Mixkit can't be reached

export type Cue = { t: number; kind: string; v?: number };
const SR = 48000;
// whoosh: transitions; click: a ring or tag snapping on; pop: an accent word or a point landing; stamp: a photo tile
// landing (a camera shutter); tick: chips, rows, the counter; swish: the name wiping in; thud: the logo hit
const SFX: Record<string, number[]> = { whoosh: [1489, 1490], click: [1113], pop: [2354], stamp: [1133], tick: [2568] };
const sfxUrl = (id: number) => `https://assets.mixkit.co/active_storage/sfx/${id}/${id}-preview.mp3`;
type Sample = { data: Float32Array; peak: number };
const bank = new Map<string, Sample | null>();

async function decodeMono(file: string, maxS = 3): Promise<Float32Array> {
  const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', file, '-t', String(maxS), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: 1 << 26 } as any) as unknown as { stdout: Buffer };
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length));
}
/** A sample normalised to a 0.7 peak, with where its peak sits (cues are placed by their peak, not their start). */
function prep(d: Float32Array): Sample {
  let pk = 0, at = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > pk) { pk = a; at = i; } }
  const g = pk > 0 ? 0.7 / pk : 1; const out = new Float32Array(d.length); for (let i = 0; i < d.length; i++) out[i] = d[i] * g;
  // where the sound is first near its peak (the attack), so a long whoosh is placed by its rush, not its tail
  let lead = at; for (let i = 0; i < at; i++) if (Math.abs(out[i]) > 0.5) { lead = i; break; }
  return { data: out, peak: lead / SR };
}
async function mixkitSfx(id: number): Promise<Sample | null> {
  const key = `mixkit-${id}`;
  if (bank.has(key)) return bank.get(key)!;
  let s: Sample | null = null;
  try {
    const f = join(DIR(), `sfx-${id}.mp3`);
    if (!existsSync(f)) { const buf = await download(sfxUrl(id), 4); if (buf.length < 2000) throw new Error('too small'); writeFileSync(f, buf); }
    s = prep(await decodeMono(f));
  } catch { s = null; }
  bank.set(key, s);
  return s;
}
// Designed stand-ins (transient + body + tail, the premium-sound recipe), and the logo thud, which is always designed
function synth(kind: string): Sample {
  const n = (s: number) => Math.round(s * SR), out = (len: number) => new Float32Array(n(len));
  let r = 12345; const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  if (kind === 'thud') {
    const d = out(0.9);
    let lp = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / SR, f = 46 + 70 * Math.exp(-t * 18), ph = 2 * Math.PI * (46 * t + (70 / 18) * (1 - Math.exp(-t * 18)));
      const body = Math.sin(ph) * Math.exp(-t * 4.2) * 0.9;
      const click = t < 0.012 ? rnd() * (1 - t / 0.012) * 0.5 : 0;
      lp += 0.03 * (rnd() - lp); const tail = lp * Math.exp(-t * 3.2) * 1.2;
      d[i] = body + click + tail + Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-t * 12) * 0.15;
    }
    return prep(d);
  }
  if (kind === 'whoosh' || kind === 'swish') {
    const len = kind === 'whoosh' ? 0.55 : 0.32, pk = kind === 'whoosh' ? 0.3 : 0.12, d = out(len);
    let a = 0, b = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / SR, env = t < pk ? Math.pow(t / pk, 2) : Math.exp(-(t - pk) * 9), c = 0.04 + 0.25 * env;
      a += c * (rnd() - a); b += 0.5 * (a - b); d[i] = (a - b) * env * 3;
    }
    return prep(d);
  }
  const tone = (f: number, len: number, dec: number, f2?: number) => { const d = out(len); for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = Math.sin(2 * Math.PI * (f2 ? f + (f2 - f) * Math.min(1, t / len) : f) * t) * Math.exp(-t * dec) + (t < 0.003 ? rnd() * 0.4 : 0); } return d; };
  if (kind === 'pop') return prep(tone(620, 0.16, 26, 980));
  if (kind === 'stamp') { const d = tone(180, 0.18, 30); for (let i = 0; i < n(0.02); i++) d[i] += rnd() * (1 - i / n(0.02)) * 0.8; return prep(d); }
  if (kind === 'click') { const d = tone(2300, 0.03, 120); const e = tone(900, 0.07, 60); const m = out(0.1); m.set(d); for (let i = 0; i < e.length && i + n(0.028) < m.length; i++) m[i + n(0.028)] += e[i]; return prep(m); }
  return prep(tone(1320, 0.09, 45)); // tick
}
async function sampleFor(kind: string, take: number): Promise<Sample> {
  const ids = SFX[kind] ?? [];
  if (ids.length) { const s = await mixkitSfx(ids[take % ids.length]); if (s) return s; }
  const key = `synth-${kind}`;
  if (!bank.get(key)) bank.set(key, synth(kind));
  return bank.get(key)!;
}

/** Loudness of a WAV: integrated LUFS and true peak (dBTP), from ffmpeg's ebur128. */
export async function loudness(wav: string): Promise<{ lufs: number; tp: number }> {
  const r = await run(FFMPEG, ['-hide_banner', '-nostats', '-i', wav, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { maxBuffer: 1 << 24 }).catch((e) => e);
  const s = String(r?.stderr ?? '');
  const sum = s.slice(s.lastIndexOf('Summary:'));
  return { lufs: parseFloat(/I:\s+(-?[\d.]+) LUFS/.exec(sum)?.[1] ?? 'NaN'), tp: parseFloat(/Peak:\s+(-?[\d.]+) dBFS/.exec(sum)?.[1] ?? 'NaN') };
}

/** Level a mix with one linear gain to −15 LUFS, true peak at or under −1.5 dBTP after the AAC encode (the WAV aims at
 *  −3); a gentle limiter only when the peaks wouldn't allow the gain. Returns a 48 kHz stereo 16-bit WAV. */
export async function levelWav(input: Buffer, target = -15): Promise<{ wav: Buffer; lufs: number; tp: number }> {
  const tmp = join(DIR(), `lvl-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(tmp, { recursive: true });
  try {
    const a = join(tmp, 'in.wav'), b = join(tmp, 'out.wav');
    writeFileSync(a, input);
    const m = await loudness(a);
    if (!Number.isFinite(m.lufs)) throw new Error('could not measure the mix');
    // the AAC encode adds up to ~1.3 dB of inter-sample peak, so the WAV keeps 3 dB of room
    const gain = target - m.lufs, room = -3.0 - m.tp;
    const af = gain <= room ? `volume=${gain.toFixed(2)}dB` : `volume=${gain.toFixed(2)}dB,alimiter=limit=${Math.pow(10, -4 / 20).toFixed(4)}:attack=2:release=80:level=false`;
    await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-i', a, '-af', af, '-ar', String(SR), '-ac', '2', '-c:a', 'pcm_s16le', b]);
    const r = await loudness(b);
    return { wav: readFileSync(b), ...r };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

function wavF32(ch: Float32Array[], sr = SR): Buffer {
  const n = ch[0].length, c = ch.length, buf = Buffer.alloc(44 + n * c * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * c * 4, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(3, 20); buf.writeUInt16LE(c, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * c * 4, 28); buf.writeUInt16LE(c * 4, 32); buf.writeUInt16LE(32, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * c * 4, 40);
  for (let i = 0, o = 44; i < n; i++) for (let k = 0; k < c; k++, o += 4) buf.writeFloatLE(ch[k][i], o);
  return buf;
}

/** The promo's soundtrack: the track aimed so its lift lands on `payoff`, one take trimmed with atrim, the music dipped
 *  under the logo hit, a fade over the end card, a real sound on every cue, then levelled. Without a track, the cues
 *  alone over `bed` (the synthesised score). Returns the WAV and what was measured. */
export async function promoMix(o: { track?: Track; seconds: number; payoff?: number; cues: Cue[]; seed?: number; bed?: Buffer; fadeOut?: number }): Promise<{ wav: Buffer; lufs: number; tp: number; offset?: number; lift?: number }> {
  const n = Math.round(o.seconds * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  let aim: { offset: number; lift?: number } | undefined;
  const tmp = join(DIR(), `mix-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(tmp, { recursive: true });
  try {
    if (o.track || o.bed) {
      let src: string, graph: string;
      if (o.track) {
        const file = await trackFile(o.track);
        aim = await aimTrack(o.track, o.seconds, o.payoff);
        src = file; graph = `[0:a]atrim=start=${aim.offset.toFixed(3)}:end=${(aim.offset + o.seconds).toFixed(3)},asetpts=PTS-STARTPTS,aresample=${SR}[m]`;
      } else { src = join(tmp, 'bed.wav'); writeFileSync(src, o.bed!); graph = `[0:a]atrim=0:${o.seconds.toFixed(3)},asetpts=PTS-STARTPTS,aresample=${SR}[m]`; }
      const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', src, '-filter_complex', graph, '-map', '[m]', '-ac', '2', '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: 1 << 28, timeout: 120_000 } as any) as unknown as { stdout: Buffer };
      const f = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length));
      // envelope: a 20 ms fade-in, a dip of 4.5 dB around each logo hit, and the fade-out on the end card
      const fade = o.fadeOut ?? Math.min(1.6, Math.max(0.6, o.seconds / 12));
      const hits = o.cues.filter((c) => c.kind === 'thud').map((c) => c.t);
      const dip = Math.pow(10, -4.5 / 20);
      for (let i = 0; i < n && 2 * i + 1 < f.length; i++) {
        const t = i / SR;
        let g = Math.min(1, t / 0.02) * Math.min(1, Math.max(0, (o.seconds - t) / fade));
        for (const h of hits) { const d = t - h; if (d > -0.04 && d < 0.75) g *= d < 0 ? 1 - (1 - dip) * (d + 0.04) / 0.04 : d < 0.25 ? dip : dip + (1 - dip) * (d - 0.25) / 0.5; }
        L[i] = f[2 * i] * g; R[i] = f[2 * i + 1] * g;
      }
    }
    // the sounds: each cue placed by its sample's attack, 3-8% pitch and ±1.5 dB scattered per take, a touch of width
    let r = (o.seed ?? 7) >>> 0 || 7; const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296);
    const SFX_LEVEL = 0.55;
    for (const [k, c] of o.cues.entries()) {
      const take = Math.floor(rnd() * 3);
      const s = await sampleFor(c.kind, take + k);
      const pitch = c.kind === 'thud' ? 1 : 1 + (rnd() < 0.5 ? -1 : 1) * (0.03 + 0.05 * rnd());
      const gain = (c.v ?? 0.5) * SFX_LEVEL * Math.pow(10, ((rnd() * 2 - 1) * 1.5) / 20);
      const pan = (rnd() * 2 - 1) * 0.15;
      const start = c.t - s.peak / pitch;
      const len = Math.floor(s.data.length / pitch);
      for (let j = 0; j < len; j++) {
        const i = Math.round((start * SR)) + j;
        if (i < 0 || i >= n) continue;
        const x = j * pitch, x0 = Math.floor(x), fr = x - x0, v = (s.data[x0] ?? 0) * (1 - fr) + (s.data[x0 + 1] ?? 0) * fr;
        L[i] += v * gain * (1 - pan); R[i] += v * gain * (1 + pan);
      }
    }
    const lv = await levelWav(wavF32([L, R]));
    return { ...lv, offset: aim?.offset, lift: aim?.lift };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

/** The UI reel's soundtrack (apps): the track from its first full-strength downbeat, trimmed with atrim (never
 *  stretched: pick it within 1.5% of the reel's tempo with pickTrack), with the scene's own whooshes and impacts
 *  underneath, then levelled. Returns a 48 kHz stereo WAV. `tempo` is accepted for older callers and ignored. */
export async function trackAudio(t: Track, seconds: number, o: { tempo?: number; sfx?: Buffer } = {}): Promise<Buffer> {
  const file = await trackFile(t);
  const grid = await trackGrid(t);
  const tmp = join(DIR(), `mix-${process.pid}-${Date.now()}`);
  mkdirSync(tmp, { recursive: true });
  try {
    const out = join(tmp, 'out.wav'), sfx = join(tmp, 'sfx.wav');
    const fadeOut = Math.min(1.6, seconds / 6);
    const music = `[0:a]atrim=start=${grid.start.toFixed(3)}:end=${(grid.start + seconds).toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,afade=t=in:d=0.02,afade=t=out:st=${(seconds - fadeOut).toFixed(3)}:d=${fadeOut.toFixed(3)}[m]`;
    const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', file];
    let graph = music;
    if (o.sfx) {
      writeFileSync(sfx, o.sfx);
      args.push('-i', sfx);
      graph += `;[1:a]aresample=48000,volume=0.22,atrim=0:${seconds.toFixed(3)}[s];[m][s]amix=inputs=2:duration=first:normalize=0[a]`;
    } else graph += ';[m]anull[a]';
    args.push('-filter_complex', graph, '-map', '[a]', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', out);
    await run(FFMPEG, args, { maxBuffer: 1 << 24, timeout: 120_000 });
    return (await levelWav(readFileSync(out))).wav;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
