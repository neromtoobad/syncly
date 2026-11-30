/* Promo engine: a full-frame motion ad for a shop, a kitchen or a service, built from a storyboard, in the house
 * style of the owner's own films: a light paper ground, one accent, a display face plus a mono, words that blur in
 * one group per half beat with the accent word landing on a beat, something happening on every beat, one family of
 * transitions per film, and an end card where the last picture shrinks into the logo tile.
 *
 * The storyboard (window.PROMO) picks scenes from a fixed set of templates and fills in the copy and photos; the engine
 * lays them out for the format, fits every line of text to its box, and animates each frame as a pure function of
 * time, so the renderer can seek to any frame. Every scene is cut on the music's beat (PROMO.bpm), and every event
 * inside a scene is placed on that beat grid too. Each event also lists a sound cue (window.__cues) so the mix can put
 * a real sound on its exact frame; window.__payoff is the logo hit, where the music's drop is aimed.
 *
 * Renderer contract (same as reel.js): window.READY (promise), renderFrame(n), TOTAL_FRAMES, FPS, __starts, __rest,
 * __cues, __payoff, renderAudio() -> { wav } (the synthesised fallback score when no licensed track is available).
 */
(() => {
  const P = window.PROMO;
  const [W, H] = P.size, FPS = P.fps || 30, BPM = P.bpm || 120, B = 60 / BPM;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const prog = (lt, start, len) => clamp((lt - start) / len);
  // eases by role (GSAP names): entrances expo.out / power4.out, exits power2.in / power3.in, camera power2.inOut
  const expoOut = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(t)));
  const p4Out = (t) => 1 - Math.pow(1 - clamp(t), 5);
  const p3In = (t) => Math.pow(clamp(t), 4);
  const p2In = (t) => Math.pow(clamp(t), 3);
  const p2InOut = (t) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const p3InOut = (t) => { t = clamp(t); return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2; };
  const backOut = (t, c1 = 1.6) => { t = clamp(t); const c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  const esc = (s) => String(s ?? '').replace(/\*/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const fmt = W > H * 1.2 ? 'landscape' : H > W * 1.2 ? 'vertical' : 'square';
  const U = Math.min(W, H) / 100; // one unit: 1% of the short side
  const pal = Object.assign({ accent: '#8a5a00', dark: '#141414', light: '#f4f2ec', onAccent: '#f4f2ec', accentOnDark: '#f2b705' }, P.palette || {});
  if (!pal.fill) pal.fill = pal.accent;
  const root = document.documentElement;
  root.style.setProperty('--u', `${U}px`);
  for (const [k, v] of Object.entries(pal)) root.style.setProperty(`--${k}`, v);
  const F = P.font || {};
  root.style.setProperty('--display', `'${F.display || 'Inter Tight'}', system-ui, sans-serif`);
  root.style.setProperty('--body', `'${F.body || 'Inter Tight'}', system-ui, sans-serif`);
  root.style.setProperty('--mono', `'${F.mono || 'JetBrains Mono'}', ui-monospace, monospace`);
  root.style.setProperty('--accentFace', `'${F.accentFace || F.display || 'Inter Tight'}', serif`);
  root.style.setProperty('--dw', String(F.weight || 800));
  document.body.classList.add(fmt);
  if (F.serif) document.body.classList.add('serif');

  /* ---------- timeline ---------- */
  let t0 = 0;
  const scenes = P.scenes.map((s, i) => { const x = { ...s, i, id: s.id || `s${i}`, t0 }; t0 += s.dur; x.t1 = t0; return x; });
  const DUR = t0, N = Math.round(DUR * FPS);
  const stateAt = (t) => { for (let i = scenes.length - 1; i >= 0; i--) if (t >= scenes[i].t0 - 1e-6) return i; return 0; };

  /* ---------- building blocks ---------- */
  // "*word*" marks the accent: in the accent colour (or the italic serif), landing on a beat
  const words = (text) => {
    let open = false; const out = [];
    for (let tok of String(text ?? '').split(/\s+/).filter(Boolean)) {
      let acc = open;
      if (tok.startsWith('*')) { acc = true; open = true; tok = tok.slice(1); }
      let close = false;
      if (tok.endsWith('*')) { close = true; tok = tok.slice(0, -1); }
      tok = tok.replace(/\*/g, '');
      if (tok) out.push(`<span class="w${acc ? ' acc' : ''}">${esc(tok)}</span>`);
      if (close) open = false;
    }
    return out.join(' ');
  };
  const cut = (src) => !!(P.cutouts && P.cutouts.includes(src));
  const tile = (src, cls = '') => `<div class="tile${cut(src) ? ' cut' : ''} ${cls}"><img src="${src}" alt=""><div class="ring"></div></div>`;
  const logoTile = (cls) => (P.brand && P.brand.logo ? `<div class="${cls}${P.brand.logoCover ? ' cover' : ''}"><img src="${P.brand.logo}" alt=""></div>` : cls === 'logo' ? `<div class="logo mono-logo">${esc((P.brand && P.brand.name || '?').trim().slice(0, 1))}</div>` : '');
  const kicker = (t) => (t ? `<div class="kicker" data-fit><span class="dot"></span>${esc(t)}</div>` : '');
  const tagb = (t) => (t ? `<div class="tagb" data-fit>${esc(t)}</div>` : '');
  const title = (t, cls = 'title') => `<div class="${cls}" data-fit><div class="tx">${words(t)}</div></div>`;

  // vertical and square lay scenes out as one block centred in the safe frame (FLOW); landscape places them side by side
  const FLOW = fmt !== 'landscape';
  const wrap = (type, pic, copy, side) => (FLOW && !side ? `<div class="L ${type}"><div class="F flow">${pic}${copy}</div></div>` : `<div class="L ${type}">${pic}${copy}</div>`);
  const T = {
    // vertical and square stack one centred block (headline, then the photo right under it at full width); landscape
    // keeps the headline and the photo side by side
    hook: (s) => FLOW
      ? `<div class="L hook${s.photo ? ' withphoto' : ''}"><div class="F flow"><div class="top">${logoTile('hook-logo')}${kicker(s.eyebrow)}</div>
          <div class="hl" data-fit data-grow>${(s.lines || [s.text]).map((l) => `<div class="ln">${words(l)}</div>`).join('')}</div>
          ${s.photo ? tile(s.photo, 'hero') : ''}</div></div>`
      : `<div class="L hook${s.photo ? ' withphoto' : ''}">
        ${s.photo ? tile(s.photo, 'hero') : ''}
        <div class="F"><div class="top">${logoTile('hook-logo')}${kicker(s.eyebrow)}</div>
          <div class="hl" data-fit>${(s.lines || [s.text]).map((l) => `<div class="ln">${words(l)}</div>`).join('')}</div></div></div>`,
    product: (s) => wrap('product', tile(s.photo, 'hero'), `<div class="copy">${tagb(s.tag)}${title(s.title)}${s.price ? `<div class="pricetag"><span data-fit>${esc(s.price)}</span><div class="ring"></div></div>` : ''}</div>`),
    showcase: (s) => wrap('showcase', tile(s.photo, 'hero'), `<div class="copy">${tagb(s.tag)}${title(s.title)}${s.note ? `<div class="note" data-fit>${esc(s.note)}</div>` : ''}${s.price ? `<div class="pricetag"><span data-fit>${esc(s.price)}</span><div class="ring"></div></div>` : ''}</div>`, fmt === 'square'),
    grid: (s) => `<div class="L grid n${Math.min(4, (s.photos || []).length)}"><div class="F">
        ${title(s.title)}
        <div class="g-tiles">${(s.photos || []).slice(0, 4).map((p) => tile(p)).join('')}</div>
        ${s.items && s.items.length ? `<div class="g-items" data-fit>${s.items.slice(0, 6).map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div>` : '<div></div>'}
      </div></div>`,
    list: (s) => `<div class="L list"><div class="F">${title(s.title)}
        <div class="rows">${(s.items || []).slice(0, 6).map((x) => `<div class="row"><span class="dot"></span><span class="rt" data-fit>${esc(x)}</span></div>`).join('')}</div></div></div>`,
    points: (s) => `<div class="L points${s.photo ? ' withphoto' : ''}">${s.photo && fmt !== 'vertical' ? tile(s.photo, 'hero') : ''}<div class="F${fmt === 'vertical' ? ' flow' : ''}">${s.photo && fmt === 'vertical' ? tile(s.photo, 'hero') : ''}${title(s.title)}
        <div class="rows">${(s.points || []).slice(0, 4).map((x) => `<div class="row"><span class="tick"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg></span><span class="rt" data-fit>${esc(x)}</span></div>`).join('')}</div></div></div>`,
    statement: (s) => `<div class="L statement ${s.tone || 'light'}"><div class="F">${title(s.text, 'st')}</div></div>`,
    price: (s) => `<div class="L pricebig"><div class="F">${kicker(s.label)}
        <div class="pb-num" data-fit>${esc(s.price)}</div><div class="pb-bar"></div>
        ${s.note ? `<div class="pb-note" data-fit>${esc(s.note)}</div>` : ''}</div></div>`,
    cta: (s) => `<div class="L cta">
        <div class="F">${logoTile('logo')}
          <div class="brand" data-fit><span class="bw">${esc(s.brand || (P.brand && P.brand.name) || '')}</span></div>
          ${s.headline ? title(s.headline, 'cta-hl') : ''}
          <div class="action" data-fit><span>${esc(s.action)}</span></div>
          ${kicker(s.sub)}
        </div>${s.world ? `<div class="world${cut(s.world) ? ' cut' : ''}"><img src="${s.world}" alt=""></div>` : ''}</div>`,
  };

  // the end card's opening picture: the last photo shown before it, so the film's world shrinks into the logo
  for (let i = scenes.length - 1; i > 0; i--) if (scenes[i].type === 'cta') {
    for (let k = i - 1; k >= 0; k--) { const p = scenes[k].photo || (scenes[k].photos || [])[0]; if (p) { scenes[i].world = p; break; } }
  }

  const stage = document.getElementById('stage');
  const layers = scenes.map((s) => {
    const el = document.createElement('div');
    el.className = 'scene';
    el.innerHTML = (T[s.type] || T.statement)(s);
    stage.appendChild(el);
    return el;
  });

  /* ---------- fit every text box: shrink the font until it fits, once, after fonts load ---------- */
  function fitAll() {
    // headlines marked data-grow first grow until their widest line fills ~90% of the frame's width (2x at most)
    for (const el of document.querySelectorAll('[data-grow]')) {
      const lines = [...el.querySelectorAll('.ln')];
      if (!lines.length) continue;
      const widest = () => Math.max(...lines.map((l) => { const r = document.createRange(); r.selectNodeContents(l); return r.getBoundingClientRect().width; }));
      const target = el.clientWidth * 0.9, base = parseFloat(getComputedStyle(el).fontSize);
      let size = base, guard = 40;
      while (widest() < target && size < base * 2 && guard-- > 0) { size *= 1.04; el.style.fontSize = `${size}px`; }
      while (widest() > el.clientWidth && guard-- > -40) { size *= 0.97; el.style.fontSize = `${size}px`; }
    }
    for (const el of document.querySelectorAll('[data-fit]:not([data-grow])')) {
      const cs = getComputedStyle(el);
      let size = parseFloat(cs.fontSize);
      const min = size * 0.42;
      const tx = el.firstElementChild && el.firstElementChild.classList.contains('tx') ? el.firstElementChild : null;
      // 2px of slack: clientHeight rounds a fractional line height, scrollHeight rounds up, so a box that fits can read 2px over
      const over = tx
        ? () => tx.scrollWidth > tx.clientWidth + 1 || tx.offsetHeight > el.clientHeight + 2
        : () => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2;
      let guard = 60;
      while (over() && size > min && guard-- > 0) { size *= 0.94; el.style.fontSize = `${size}px`; }
    }
    // the lines of one list share one size: the smallest any of them needed
    for (const rows of document.querySelectorAll('.rows')) {
      const rts = [...rows.querySelectorAll('.rt')];
      const min = Math.min(...rts.map((r) => parseFloat(getComputedStyle(r).fontSize)));
      rts.forEach((r) => { r.style.fontSize = `${min}px`; });
    }
  }

  /* ---------- the plan: when each thing happens in a scene, in seconds from its start, all on the beat grid ---------- */
  const q = (L, sel) => [...L.querySelectorAll(sel)];
  const SEED = Math.abs(Math.floor(P.seed || 0));
  // one transition family per film (launch-storyboard: one family of moves, repeated as the film's signature)
  const FAMILY = P.family || ['iris', 'whip', 'blur'][SEED % 3];
  const IN = 0.3, OUT = 0.16; // entrance and exit (exits about 40% shorter)

  // words: one group per half beat (or faster when there are many), the accent group snapped to the next beat
  function wordPlan(ws, start, step) {
    let t = start, prevAcc = false;
    return ws.map((w) => {
      const acc = w.classList.contains('acc');
      if (acc && !prevAcc && t > 0) t = Math.max(t, Math.ceil(t / B - 1e-6) * B);
      const at = t; t += acc && prevAcc ? 0.07 : step; prevAcc = acc;
      return at;
    });
  }
  const stepsAfter = (from, dur) => { const out = []; for (let b = Math.ceil(from / B / 2) * 2 * B; b < dur - 0.5; b += 2 * B) out.push(b); return out; };

  function plan(s, L) {
    const dur = s.dur, pl = { words: [], ev: [], cam: { from: 1.06, push: null, steps: [] } };
    const ws = q(L, '.w');
    const cue = (at, kind, v) => pl.ev.push({ at, kind, v });
    const hero = L.querySelector('.tile.hero');
    switch (s.type) {
      case 'hook': {
        // frame 0 is the thumbnail: the kicker, the first words and the photo are already there
        pl.kicker = -1; pl.logo = -1;
        const first = ws.length > 4 ? 2 : 1;
        pl.words = ws.map((_, k) => (k < first ? -1 : 0));
        const rest = wordPlan(ws.slice(first), B / 2, B / 2);
        rest.forEach((t, k) => { pl.words[first + k] = t; });
        ws.forEach((w, k) => { if (w.classList.contains('acc') && pl.words[k] > 0 && !(k > 0 && ws[k - 1].classList.contains('acc'))) cue(pl.words[k], 'pop', 0.55); });
        pl.cam = { from: 1.12, settle: B * 1.2, push: hero ? Math.min(4 * B, dur - 0.6) : null, steps: [] };
        break;
      }
      case 'product': case 'showcase': {
        pl.words = wordPlan(ws, 0.08, Math.min(B / 4, 0.16));
        pl.tag = B; cue(B, 'click', 0.45);
        if (s.type === 'showcase') pl.note = 2 * B;
        const hasPrice = !!L.querySelector('.pricetag');
        if (hasPrice) { pl.price = (s.type === 'showcase' ? 3 : 2) * B; cue(pl.price, 'click', 0.6); }
        const ring = hero && hero.classList.contains('cut') && !hasPrice ? 3 * B : null;
        if (ring != null) { pl.ring = ring; cue(ring, 'click', 0.5); }
        pl.cam.push = Math.min((ring != null || hasPrice ? 4 : 3) * B, dur - 0.6);
        pl.cam.steps = stepsAfter(pl.cam.push + 2 * B, dur);
        break;
      }
      case 'grid': {
        pl.words = wordPlan(ws, 0.05, Math.min(B / 4, 0.14));
        pl.tiles = q(L, '.g-tiles .tile').map((_, k) => (k + 1) * B / 2);
        pl.tiles.forEach((t) => cue(t, 'stamp', 0.4));
        const after = (pl.tiles.length + 2) * B / 2;
        pl.chips = q(L, '.chip').map((_, k) => after + k * B / 4);
        pl.chips.forEach((t, k) => { if (k % 2 === 0) cue(t, 'tick', 0.3); });
        pl.gpush = Math.min(Math.ceil((after + pl.chips.length * B / 4) / B) * B + B, dur - 0.6);
        break;
      }
      case 'list': case 'points': {
        pl.words = wordPlan(ws, 0.05, Math.min(B / 4, 0.14));
        pl.rows = q(L, '.row').map((_, k) => (k + 1) * B);
        pl.rows.forEach((t) => cue(t, s.type === 'points' ? 'pop' : 'tick', 0.45));
        if (hero) { pl.cam.push = Math.min((pl.rows.length + 1) * B, dur - 0.6); pl.cam.steps = stepsAfter(pl.cam.push + 2 * B, dur); }
        break;
      }
      case 'statement': {
        pl.words = wordPlan(ws, 0.05, B / 2);
        ws.forEach((w, k) => { if (w.classList.contains('acc') && !(k > 0 && ws[k - 1].classList.contains('acc'))) cue(pl.words[k], 'pop', 0.55); });
        break;
      }
      case 'price': {
        pl.kicker = 0; pl.count = [B / 2, 2 * B]; pl.bar = 2 * B; pl.note = 3 * B;
        for (let t = B / 2; t < 2 * B - 1e-6; t += B / 4) cue(t, 'tick', 0.22);
        cue(2 * B, 'click', 0.7);
        break;
      }
      case 'cta': {
        // the world shrinks into the logo tile (0.4 s), the logo lands on beat 1 (the payoff), the name wipes in,
        // then the headline, the action and the kicker; after that nothing moves for at least 2 s
        pl.shrink = [0, Math.min(0.4, B * 0.9)];
        pl.logo = B; cue(B, 'thud', 0.8);
        pl.brand = 2 * B; cue(2 * B, 'swish', 0.3);
        pl.words = wordPlan(ws, 2.5 * B, Math.min(B / 4, 0.14));
        pl.action = 3 * B; cue(3 * B, 'tick', 0.35);
        pl.kicker = 3.5 * B;
        break;
      }
    }
    if (s.type !== 'cta' && s.type !== 'hook' && hero && pl.cam.push == null) pl.cam.push = Math.min(3 * B, dur - 0.6);
    return pl;
  }

  /* ---------- per-frame animation ---------- */
  const blurIn = (el, lt, at, len = 0.14, px = 12) => { if (!el) return; const p = p4Out((lt - at) / len); el.style.opacity = String(p); el.style.filter = p >= 1 ? '' : `blur(${(1 - p) * px}px)`; };
  const snap = (el, lt, at, from = 1.25) => { if (!el) return; const p = expoOut((lt - at) / 0.32); el.style.opacity = String(clamp((lt - at) / 0.06)); el.style.transform = `scale(${from + (1 - from) * p})`; };
  function wordsAnim(L, lt, pl) {
    q(L, '.w').forEach((w, k) => {
      const at = pl.words[k] ?? 0;
      blurIn(w, lt, at);
      w.style.transform = w.classList.contains('acc') ? `scale(${1.18 - 0.18 * expoOut((lt - at) / 0.32)})` : '';
    });
  }
  // the camera on a photo: settles on entry, pushes in on a beat, then steps in a little every two beats
  function camera(img, lt, c) {
    if (!img) return;
    let s = 1 + ((c.from || 1.06) - 1) * (1 - expoOut(lt / (c.settle || 0.6)));
    if (c.push != null) s += 0.08 * p2InOut((lt - c.push) / 0.46);
    for (const st of c.steps || []) s += 0.03 * p2InOut((lt - st) / 0.46);
    s += 0.012 * Math.max(0, lt); // and a slow drift underneath, so a photo is never a still
    img.style.transform = `scale(${s})`;
  }

  const A = {
    hook(L, lt, s, pl) {
      blurIn(L.querySelector('.kicker'), lt, pl.kicker); blurIn(L.querySelector('.hook-logo'), lt, pl.logo);
      wordsAnim(L, lt, pl); camera(L.querySelector('.tile.hero img'), lt, pl.cam);
    },
    product(L, lt, s, pl) {
      wordsAnim(L, lt, pl); snap(L.querySelector('.tagb'), lt, pl.tag);
      blurIn(L.querySelector('.note'), lt, pl.note ?? 0, 0.2);
      const pt = L.querySelector('.pricetag');
      if (pt) { snap(pt, lt, pl.price, 1.3); snap(pt.querySelector('.ring'), lt, pl.price + 0.05, 1.25); }
      if (pl.ring != null) snap(L.querySelector('.tile.hero .ring'), lt, pl.ring);
      camera(L.querySelector('.tile.hero img'), lt, pl.cam);
    },
    grid(L, lt, s, pl) {
      wordsAnim(L, lt, pl);
      q(L, '.g-tiles .tile').forEach((t, k) => { const p = expoOut((lt - pl.tiles[k]) / 0.32); t.style.opacity = String(clamp((lt - pl.tiles[k]) / 0.05)); t.style.transform = `scale(${1.08 - 0.08 * p})`; });
      q(L, '.g-tiles .tile img').forEach((im) => { im.style.transform = `scale(${1 + 0.06 * p2InOut((lt - pl.gpush) / 0.46) + 0.012 * Math.max(0, lt)})`; });
      q(L, '.chip').forEach((c, k) => snap(c, lt, pl.chips[k], 1.2));
    },
    list(L, lt, s, pl) {
      wordsAnim(L, lt, pl);
      q(L, '.row').forEach((r, k) => { blurIn(r, lt, pl.rows[k], 0.16, 10); const tk = r.querySelector('.tick, .dot'); if (tk) tk.style.transform = `scale(${0.4 + 0.6 * backOut((lt - pl.rows[k]) / 0.3)})`; });
      camera(L.querySelector('.tile.hero img'), lt, pl.cam);
    },
    statement(L, lt, s, pl) { wordsAnim(L, lt, pl); },
    price(L, lt, s, pl) {
      blurIn(L.querySelector('.kicker'), lt, pl.kicker);
      const num = L.querySelector('.pb-num');
      if (num) {
        const m = /\d[\d,.]*/.exec(s.price);
        const p = expoOut((lt - pl.count[0]) / (pl.count[1] - pl.count[0]) * 1.6);
        if (m) {
          const target = parseFloat(m[0].replace(/,/g, '')), dec = (m[0].split('.')[1] || '').length;
          const v = lt >= pl.count[1] ? target : target * p;
          const shown = v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: m[0].includes(',') });
          num.textContent = s.price.slice(0, m.index) + shown + s.price.slice(m.index + m[0].length);
        }
        num.style.opacity = String(clamp((lt - pl.count[0] + 0.1) / 0.1));
        num.style.transform = `scale(${1 + 0.12 * (1 - expoOut((lt - pl.count[1]) / 0.32)) * (lt >= pl.count[1] ? 1 : 0)})`;
      }
      const bar = L.querySelector('.pb-bar'); if (bar) bar.style.transform = `scaleX(${expoOut((lt - pl.bar) / 0.36)})`;
      blurIn(L.querySelector('.pb-note'), lt, pl.note, 0.2);
    },
    cta(L, lt, s, pl) {
      const world = L.querySelector('.world'), logo = L.querySelector('.logo');
      if (world && logo && pl.rect) {
        const p = p3InOut((lt - pl.shrink[0]) / (pl.shrink[1] - pl.shrink[0])), r = pl.rect;
        world.style.clipPath = `inset(${r.top * p}px ${r.right * p}px ${r.bottom * p}px ${r.left * p}px round ${r.radius * p}px)`;
        world.style.opacity = lt >= pl.logo + 0.05 ? '0' : '1';
      }
      if (logo) { const p = lt - pl.logo; logo.style.opacity = String(clamp(p / 0.04)); logo.style.transform = `scale(${0.9 + 0.1 * backOut(p / 0.3, 1.8)})`; }
      const bw = L.querySelector('.bw');
      if (bw) { const p = expoOut((lt - pl.brand) / 0.36); bw.style.clipPath = `inset(-10% ${(1 - p) * 100}% -10% 0)`; bw.style.opacity = lt >= pl.brand ? '1' : '0'; }
      wordsAnim(L, lt, pl);
      blurIn(L.querySelector('.action'), lt, pl.action, 0.18);
      blurIn(L.querySelector('.kicker'), lt, pl.kicker);
    },
  };
  A.showcase = A.product; A.points = A.list;

  function reset(L) { L.style.clipPath = ''; L.style.transform = ''; L.style.filter = ''; L.style.opacity = ''; }
  function draw(i, lt) { const s = scenes[i]; (A[s.type] || A.statement)(layers[i], lt, s, s.pl); }

  function apply(f) {
    const t = f / FPS;
    const i = stateAt(t), s = scenes[i];
    const lt = t - s.t0;
    const entering = i > 0 && lt < IN && s.type !== 'cta' && FAMILY !== 'blur';
    layers.forEach((L, k) => { L.style.display = k === i || (entering && k === i - 1) ? 'block' : 'none'; L.style.zIndex = k === i ? 2 : 1; reset(L); });
    const cur = layers[i];
    if (entering) {
      const prev = scenes[i - 1];
      if (FAMILY === 'iris') {
        draw(i - 1, prev.dur - 0.001); // the outgoing scene holds its last frame under the opening circle
        const c = prev.focus || [W / 2, H / 2], p = p3In(lt / IN) * 0.85 + 0.15 * (lt / IN);
        cur.style.clipPath = `circle(${Math.hypot(W, H) * p}px at ${c[0]}px ${c[1]}px)`;
      } else if (FAMILY === 'whip') {
        const p = expoOut(lt / IN);
        cur.style.transform = `translateX(${(1 - p) * 38}%)`;
        cur.style.filter = p < 0.98 ? `blur(${(1 - p) * 16}px)` : '';
      }
    }
    // the exit: the outgoing scene leaves in the last moment before the cut (never into the end card, which has its own move)
    const next = scenes[i + 1];
    if (next && next.type !== 'cta' && lt > s.dur - OUT) {
      const p = (lt - (s.dur - OUT)) / OUT;
      if (FAMILY === 'whip') { cur.style.transform = `translateX(${-p3In(p) * 38}%)`; cur.style.filter = `blur(${p2In(p) * 16}px)`; }
      else if (FAMILY === 'blur') { cur.style.filter = `blur(${p2In(p) * 10}px)`; cur.style.opacity = String(1 - p2In(p)); }
    }
    draw(i, lt);
    // blur family: pictures blur in with the words
    if (FAMILY === 'blur' && i > 0) q(cur, '.tile.hero').forEach((el) => blurIn(el, lt, 0, 0.2, 14));
  }

  /* ---------- boot ---------- */
  const reel = {
    DUR, BPM, FPS, N,
    PLAN: scenes.map((s) => ({ id: s.id, t0: s.t0, w: 1, h: 1, content: s.id })),
    FRAMES: () => [], HOLDS: () => [], PRESSES: () => [], clicks: () => [],
    stateAt, at: (id) => (scenes.find((s) => s.id === id) || scenes[0]).t0,
  };
  window.READY = (async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((im) => (im.complete ? 1 : new Promise((r) => { im.onload = im.onerror = r; }))));
    await new Promise((r) => setTimeout(r, 60));
    layers.forEach((L) => { L.style.display = 'block'; L.style.visibility = 'hidden'; });
    // hidden scenes only ask for their faces once laid out: wait for those too, or the fit measures a fallback font
    document.body.offsetHeight;
    await document.fonts.ready;
    await new Promise((r) => setTimeout(r, 30));
    fitAll();
    const cues = [];
    scenes.forEach((s, i) => {
      const L = layers[i];
      s.pl = plan(s, L);
      // where the iris opens from: the picture or the big number this scene was about
      const f = L.querySelector('.tile.hero, .pb-num, .g-tiles, .st, .hl, .title');
      if (f) { const r = f.getBoundingClientRect(); s.focus = [r.left + r.width / 2, r.top + r.height / 2]; }
      if (s.type === 'cta') {
        const lg = L.querySelector('.logo');
        if (lg) { const r = lg.getBoundingClientRect(); s.pl.rect = { top: r.top, left: r.left, right: W - r.right, bottom: H - r.bottom, radius: lg.classList.contains('cover') ? r.width / 2 : parseFloat(getComputedStyle(lg).borderTopLeftRadius) }; }
      }
      for (const e of s.pl.ev) cues.push({ t: Math.round((s.t0 + e.at) * 1000) / 1000, kind: e.kind, v: e.v });
      if (i > 0) cues.push({ t: s.t0, kind: s.type === 'cta' ? 'swish' : 'whoosh', v: s.type === 'cta' ? 0.35 : 0.3 });
    });
    layers.forEach((L) => { L.style.display = 'none'; L.style.visibility = ''; });
    const cta = scenes.find((s) => s.type === 'cta');
    window.renderFrame = (f) => apply(Math.max(0, Math.min(N - 1, f)));
    window.TOTAL_FRAMES = N; window.FPS = FPS; window.__starts = scenes.slice(1).map((s) => s.t0 + 0.0001);
    window.__cues = cues.filter((c) => c.t >= 0 && c.t < DUR).sort((a, b) => a.t - b.t);
    window.__payoff = cta ? cta.t0 + cta.pl.logo : DUR - 2;
    window.__family = FAMILY;
    // a still for each scene once everything in it has landed
    window.__rest = scenes.map((s) => {
      const evs = [...(s.pl.words || []), ...s.pl.ev.map((e) => e.at), s.pl.kicker ?? 0, s.pl.action ?? 0].filter((x) => x != null && x > -1);
      return s.t0 + Math.min(s.dur - 0.2, Math.max(0.5, ...evs) + 0.45);
    });
    const qs = new URLSearchParams(location.search);
    apply(qs.has('t') ? Math.round(+qs.get('t') * FPS) : 0);
    if (qs.has('play')) { const st = performance.now(); const loop = () => { apply(Math.floor((((performance.now() - st) / 1000) * FPS) % N)); requestAnimationFrame(loop); }; loop(); }
    return true;
  })();
  window.renderAudio = () => (window.ReelScore ? window.ReelScore.render(reel, Object.assign({ clicks: false, holdRiser: false }, P.score || {}), null) : Promise.reject(new Error('score.js not loaded')));
})();
