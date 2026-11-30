// Re-render every kept site with the current engine and screenshot it on a phone and a laptop, so a design
// change can be judged on real customers' sites before it ships. Nothing is published: point OUTLAY_DATA at a
// copy of the data folder (sites/ + sites-src/).
//   OUTLAY_DATA=/path/to/copy node scripts/site-preview-all.ts [outDir] [slug…]
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from '../src/config.ts';
import { rerenderAll } from '../src/site/edit.ts';
import { screenshots } from '../src/browser.ts';

const [out = join(DATA_DIR, 'preview'), ...only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const r = rerenderAll();
console.log(`re-rendered ${r.done}${r.failed.length ? `, failed: ${r.failed.join('; ')}` : ''}`);
const slugs = readdirSync(join(DATA_DIR, 'sites-src')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((s) => !only.length || only.includes(s));
for (const slug of slugs) {
  const shots = await screenshots(join(DATA_DIR, 'sites', slug, 'index.html'), [
    { name: 'phone', width: 390, height: 844, full: true },
    { name: 'laptop', width: 1440, height: 900, full: true },
  ]);
  for (const s of shots) writeFileSync(join(out, `${slug}-${s.name}.png`), s.png);
  console.log(`  ${slug}`);
}
process.exit(0);
