// node scripts/kit-preview.ts <outdir> [case…]      (KIT_REAL=1 node --env-file=.env … for a real, paid run)
// KIT_SERVICE=ad-campaign runs the Ad Campaign on the same cases (with a ₦5,000-a-day budget) instead of the Content Kit.
// Runs the whole Content Kit job in dry mode on fixture photos, with zero paid calls: the model answers come from
// src/services/content-kit.fixtures.ts, and each image "edit" is served a stand-in picture from the case's folder (in
// call order), so the flyer and posts are typeset on real photos. Every design still measures itself (cut-off,
// overlap) exactly as in a real job. Writes each case's files plus a contact sheet to <outdir>/<case>/.
// Cases: food, perfume, inverter, bottle, nophoto (all by default). Each case runs in its own process (the stand-in
// counter is per process).
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const [outArg, ...want] = process.argv.slice(2);
if (!outArg) { console.log('usage: node scripts/kit-preview.ts <outdir> [food|perfume|inverter|bottle|nophoto …]'); process.exit(1); }
const OUT = resolve(outArg);
const PHOTOS = process.env.KIT_PHOTOS ?? resolve(OUT, '..', 'testphotos'); // where the fixture photos live
const SITES = process.env.KIT_SITES ?? resolve(OUT, '..', 'prod-sites', 'sites');

type Case = { details: Record<string, unknown>; photos: string[]; logo?: string; standIns: string[] };
const CASES: Record<string, Case> = {
  food: {
    details: { name: 'Otega Restaurant', kind: 'food', offer: 'Party jollof, small chops and Nigerian soups', area: 'Lekki', city: 'Lagos', whatsapp: '0803 555 0142', instagram: undefined, menu: 'Party jollof with chicken – 4500\nSmall chops platter (20 pcs) – 12000\nEgusi soup and swallow – 5000\nFried rice and turkey – 5500\nPepper soup (goat meat) – 4000', tone: 'warm and confident' },
    photos: [join(PHOTOS, 'otega/jollof.jpg'), join(PHOTOS, 'otega/platter.jpg'), join(PHOTOS, 'otega/soup.jpg')],
    logo: join(PHOTOS, 'otega/logo.jpg'),
    standIns: [join(PHOTOS, 'otega/rice.jpg'), join(PHOTOS, 'otega/jollof.jpg'), join(PHOTOS, 'otega/swallow.jpg'), join(PHOTOS, 'otega/platter.jpg'), join(PHOTOS, 'otega/pasta.jpg'), join(PHOTOS, 'otega/soup.jpg')],
  },
  perfume: {
    details: { name: 'Scent Hub', kind: 'retail', offer: 'Original perfumes and gift sets', area: 'Ikeja', city: 'Lagos', whatsapp: '0809 555 0177', product: 'Lattafa Asad eau de parfum, 100 ml', price: '38000', promote: 'Lattafa Asad back in stock', cta: 'whatsapp' },
    photos: [join(SITES, 'bh-cosmetics-perfumes-2ec3/photo-5.jpg'), join(SITES, 'bh-cosmetics-perfumes-2ec3/photo-1.jpg')],
    standIns: [join(SITES, 'bh-cosmetics-perfumes-2ec3/photo-5.jpg'), join(SITES, 'bh-cosmetics-perfumes-2ec3/photo-4.jpg'), join(SITES, 'bh-cosmetics-perfumes-2ec3/photo-1.jpg'), join(SITES, 'bh-cosmetics-perfumes-2ec3/photo-5.jpg'), join(SITES, 'bh-cosmetics-perfumes-2ec3/photo-4.jpg'), join(SITES, 'bh-cosmetics-perfumes-2ec3/photo-1.jpg')],
  },
  inverter: {
    details: { name: 'EasyPower Solar', kind: 'retail', offer: 'Inverters, solar panels and batteries', area: 'Wuse', city: 'Abuja', whatsapp: '0812 555 0199', product: '3.5kVA hybrid inverter', price: '450,000', promote: 'Hybrid inverters in stock', website: 'easypower.ng', colour: '#1F6FEB' },
    photos: [join(PHOTOS, 'easypower/inverter2.jpg'), join(PHOTOS, 'easypower/inverter.jpg')],
    standIns: [join(PHOTOS, 'easypower/solar.jpg'), join(PHOTOS, 'easypower/inverter.jpg'), join(PHOTOS, 'easypower/solar.jpg'), join(PHOTOS, 'easypower/inverter.jpg')],
  },
  bottle: {
    // a drawn bottle already on pure white (testphotos/synthetic/bottle-white.png): the marketplace shot is made in
    // code, and the cut-out is clean enough to stand on colour (the stage layout)
    details: { name: 'Amber & Oud', kind: 'beauty', offer: 'Perfumes and body oils', area: 'Victoria Island', city: 'Lagos', whatsapp: '0818 555 0123', instagram: 'amberandoud', product: 'Amber eau de parfum, 100 ml', price: '25,000', promote: 'Amber eau de parfum' },
    photos: [join(PHOTOS, 'synthetic/bottle-white.png'), join(SITES, 'bh-cosmetics-perfumes-2ec3/photo-4.jpg')],
    standIns: [join(SITES, 'bh-cosmetics-perfumes-2ec3/photo-1.jpg'), join(SITES, 'bh-cosmetics-perfumes-2ec3/photo-4.jpg'), join(SITES, 'bh-cosmetics-perfumes-2ec3/photo-5.jpg'), join(SITES, 'bh-cosmetics-perfumes-2ec3/photo-1.jpg')],
  },
  nophoto: {
    details: { name: 'Bee’s Bakes', kind: 'food', offer: 'Celebration cakes and cupcakes', area: 'Surulere', city: 'Lagos', whatsapp: '0802 555 0110', promote: 'Birthday cakes to order', price: '25,000', colour: '#B83266' },
    photos: [], standIns: [],
  },
};

const cases = want.length ? want : Object.keys(CASES);
if (!process.env.KIT_CHILD) {
  for (const c of cases) {
    console.log(`\n=== ${c} ===`);
    const r = spawnSync(process.execPath, [process.argv[1], OUT, c], { stdio: 'inherit', env: { ...process.env, KIT_CHILD: '1' } });
    if (r.status) console.log(`${c}: exited ${r.status}`);
  }
  process.exit(0);
}

const name = cases[0], fx = CASES[name];
if (!fx) throw new Error(`no case ${name}`);
const dir = join(OUT, name), data = join(dir, '.data'), stand = join(dir, '.stand-ins');
rmSync(dir, { recursive: true, force: true });
mkdirSync(stand, { recursive: true }); mkdirSync(data, { recursive: true });
fx.standIns.forEach((f, i) => copyFileSync(f, join(stand, `${i + 1}.jpg`)));
// KIT_REAL=1 runs a real, paid job instead (real model calls, paid in USDC from the agent wallets through x402, with the
// server's own data folder and keys: run it from server/ with `node --env-file=.env`). It is for the owner to run, never
// automated; the job's cost is printed from its receipt.
const REAL = process.env.KIT_REAL === '1';
if (!REAL) {
  process.env.OUTLAY_DRY = '1';
  process.env.OUTLAY_DATA = data;
  process.env.OUTLAY_DRY_IMAGES = stand;
}

const { saveUpload } = await import('../src/uploads.ts');
const SERVICE = process.env.KIT_SERVICE ?? 'content-kit';
const contentKit = (await import('../src/services/index.ts')).SERVICES[SERVICE]; // through the index: mail.ts and the services import each other
const photos: string[] = [];
for (const f of fx.photos) photos.push((await saveUpload(readFileSync(f))).id);
const logo = fx.logo && existsSync(fx.logo) ? (await saveUpload(readFileSync(fx.logo))).id : undefined;
const details = { ...fx.details, photos, ...(logo ? { logo } : {}), ...(SERVICE === 'ad-campaign' ? { adBudget: '₦5,000 a day', adGoal: 'messages', adPlatforms: ['meta', 'tiktok'] } : {}) } as any;
const t0 = Date.now();
const job = await contentKit.run(`${SERVICE === 'ad-campaign' ? 'An ad campaign' : 'Content kit'} for ${details.name}: ${details.offer}${details.price ? `, ${details.price}` : ''}`, { details });
console.log(`${name}: ${job.status}${job.error ? ` (${job.error})` : ''} in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${job.files.length} files`);
for (const f of job.files) writeFileSync(join(dir, f.name), f.content as any);
writeFileSync(join(dir, 'delivery.md'), job.deliverable ?? '');
writeFileSync(join(dir, 'steps.txt'), (job as any).steps?.map((s: any) => `${s.agent}\t${s.step}\t${s.note}`).join('\n') ?? '');
console.log(`qa: ${job.qa?.verdict}: ${job.qa?.notes}`);
writeFileSync(join(dir, 'receipt.tsv'), job.receipt.map((r: any) => `${r.usd.toFixed(4)}\t${r.vendor}\t${r.agent}\t${r.reason}${r.dry ? '\t(dry)' : ''}`).join('\n'));
console.log(`${REAL ? 'REAL' : 'dry (listed prices)'} spend: $${job.spentUsd().toFixed(3)}; receipt in ${join(dir, 'receipt.tsv')}`);
console.log(readdirSync(dir).filter((f) => !f.startsWith('.')).join('  '));
