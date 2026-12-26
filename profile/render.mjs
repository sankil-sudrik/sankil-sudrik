// Draws every card in light and dark into profile/cards/ and writes README.md.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const here = new URL('./', import.meta.url);
const read = (file) => fs.readFileSync(new URL(file, here));
const config = JSON.parse(read('config.json'));
const color = process.env.CARD_COLOR || config.color; // CARD_COLOR=blue npm run render tries another one
const palette = config.colors[color];
if (!palette) throw new Error(`Unknown color "${color}". Choose one of: ${Object.keys(config.colors).join(', ')}`);
const dataFile = new URL('data/github.json', here);
const isSample = !fs.existsSync(dataFile);

const require = createRequire(import.meta.url);
const fontFile = (weight) => fs.readFileSync(require.resolve(`@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${weight}-normal.woff2`));
const FONTS = { 400: fontFile(400), 700: fontFile(700) };

const FULL = 1280;
const HALF = 630;
const PAD = 44;
const CHAR = 0.6; // JetBrains Mono: every letter is 0.6em wide

// ---------- helpers ----------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const n = (v) => +v.toFixed(2);
const fmt = (v) => v.toLocaleString('en-US');
const plural = (v, word) => `${fmt(v)} ${word}${v === 1 ? '' : 's'}`;
const textWidth = (s, size) => s.length * size * CHAR;
const range = (count) => Array.from({ length: count }, (_, i) => i);
const clip = (s, max) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

function hash(s) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}
const rand = (...seed) => hash(seed.join('/')) / 2 ** 32; // same input, same number: renders stay identical

function mix(a, b, t) {
  const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

function wrap(s, max, lines) {
  const out = [''];
  for (const word of s.split(' ')) {
    const last = out.at(-1);
    if (!last) out[out.length - 1] = word;
    else if (`${last} ${word}`.length <= max) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  if (out.length > lines) return [...out.slice(0, lines - 1), clip(out.slice(lines - 1).join(' '), max)];
  return out.map((l) => clip(l, max));
}

const parseDay = (d) => new Date(`${d}T00:00:00Z`);
const day = (d, year = false) =>
  parseDay(d).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(year && { year: 'numeric' }) });
const span = (s) => (s.length ? (s.from === s.to ? day(s.from, true) : `${day(s.from)} - ${day(s.to, true)}`) : 'No streak yet');

// ---------- a card ----------

// Every moving part gets its own keyframes on one shared clock, so the whole card builds, holds,
// clears and starts again together. Without animation, everything rests in its finished state.
class Card {
  constructor(name, width, height, theme, period = 12) {
    Object.assign(this, { name, width, height, theme, period });
    this.c = palette[theme];
    this.accent = theme === 'dark' ? this.c.squares[4] : this.c.squares[3];
    this.body = [];
    this.defs = [];
    this.keys = new Map();
    this.chars = { 400: new Set(), 700: new Set() };
  }

  add(...parts) { this.body.push(...parts); return this; }

  key(css) {
    if (!this.keys.has(css)) this.keys.set(css, `k${this.keys.size.toString(36)}`);
    return this.keys.get(css);
  }

  // Appear at `at` seconds, stay, then clear just before the loop restarts.
  show(at, from = 'transform:scale(.2)', dur = 0.35, ease = 'cubic-bezier(.3,1.6,.5,1)') {
    const T = this.period;
    const pct = (s) => `${n((s / T) * 100)}%`;
    const start = Math.round(at * 20) / 20;
    const clear = T - 1.3 + Math.min(start / 4, 1) * 0.5;
    const move = from ? `;${from}` : '';
    const rest = from ? ';transform:none' : '';
    return this.key(
      `0%,${pct(start)}{opacity:0${move};animation-timing-function:${ease}}` +
      `${pct(start + dur)},${pct(clear)}{opacity:1${rest}}${pct(clear + 0.3)},100%{opacity:0${move}}`);
  }

  fade(at) { return this.show(at, '', 0.4, 'ease-out'); }

  // Visible only between two moments; hidden in the finished card.
  flash(from, to) {
    const pct = (s) => `${n((s / this.period) * 100)}%`;
    return `off ${this.key(`0%,${pct(from)}{opacity:0}${pct(from + 0.2)},${pct(to)}{opacity:1}${pct(to + 0.25)},100%{opacity:0}`)}`;
  }

  text(x, y, s, { size = 20, weight = 400, fill = this.c.text, anchor, cls } = {}) {
    for (const ch of String(s)) this.chars[weight].add(ch);
    return `<text x="${n(x)}" y="${n(y)}" font-size="${size}"${weight === 700 ? ' font-weight="700"' : ''} fill="${fill}"` +
      `${anchor ? ` text-anchor="${anchor}"` : ''}${cls ? ` class="${cls}"` : ''}>${esc(s)}</text>`;
  }

  square(x, y, size, fill, cls, extra = '') {
    return `<rect x="${n(x)}" y="${n(y)}" width="${n(size)}" height="${n(size)}" rx="${n(size * 0.2)}" fill="${fill}"${cls ? ` class="${cls}"` : ''}${extra}/>`;
  }

  // Many same-coloured squares as one light path; the round stroke makes the corners.
  squares(list, size, fill) {
    const r = size * 0.2;
    const s = n(size - r * 2);
    return `<path fill="${fill}" stroke="${fill}" stroke-width="${n(r * 2)}" d="${list.map(([x, y]) => `M${n(x + r)} ${n(y + r)}h${s}v${s}h-${s}z`).join('')}"/>`;
  }

  icon(name, x, y, size, fill) {
    const found = simpleIcons[`si${name[0].toUpperCase()}${name.slice(1)}`];
    const shape = found
      ? `<path fill="${fill}" d="${found.path}"/>`
      : `<g fill="none" stroke="${fill}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${LINE_ICONS[name] ?? LINE_ICONS.code}</g>`;
    return `<g transform="translate(${n(x)} ${n(y)}) scale(${n(size / 24)})">${shape}</g>`;
  }

  heading(title, note) {
    this.add(this.text(PAD, 60, title, { size: 28, weight: 700, cls: this.fade(0) }));
    if (note) this.add(this.text(PAD + textWidth(title, 28) + 18, 60, note, { size: 18, fill: this.c.muted, cls: this.fade(0.1) }));
  }

  sampleTag() {
    if (!isSample) return;
    const w = 136;
    const x = this.width - PAD - w;
    this.add(
      `<rect x="${x}" y="38" width="${w}" height="30" rx="6" fill="none" stroke="${this.c.muted}"/>`,
      this.text(x + w / 2, 59, 'Sample data', { size: 16, fill: this.c.muted, anchor: 'middle' }));
  }

  async svg(label) {
    const faces = [];
    for (const [weight, chars] of Object.entries(this.chars)) {
      if (!chars.size) continue;
      const font = await subsetFont(FONTS[weight], [...chars].sort().join(''), { targetFormat: 'woff2' });
      faces.push(`@font-face{font-family:JBM;font-weight:${weight};src:url(data:font/woff2;base64,${font.toString('base64')}) format("woff2")}`);
    }
    const keys = [...this.keys];
    const css = `${faces.join('')}text{font-family:JBM,ui-monospace,monospace;white-space:pre}.off{opacity:0}` +
      `@media (prefers-reduced-motion:no-preference){[class]{transform-box:fill-box;transform-origin:center}` +
      keys.map(([, k]) => `.${k}{animation:${k} ${this.period}s linear infinite}`).join('') +
      `${keys.map(([body, k]) => `@keyframes ${k}{${body}}`).join('')}}`;
    const { width: w, height: h, c } = this;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">` +
      `<style>${css}</style>${this.defs.length ? `<defs>${this.defs.join('')}</defs>` : ''}` +
      `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="18" fill="${c.card}" stroke="${c.border}" stroke-width="2"/>${this.body.join('')}</svg>\n`;
  }
}

// Simple line icons for logos that simple-icons does not have (24x24).
const LINE_ICONS = {
  linkedin: '<rect x="2.5" y="2.5" width="19" height="19" rx="3"/><path d="M7.5 10.5v6M7.5 7.3v.1M11.5 16.500v-6M11.500 13.200c0-3.600 5-3.600 5 0v3.300"/>',
  mail: '<rect x="2.500" y="4.500" width="19" height="15" rx="2.500"/><path d="M3.500 6.500 12 13l8.500-6.500"/>',
  globe: '<circle cx="12" cy="12" r="9.500"/><path d="M2.500 12h19M12 2.500c-5.500 5.500-5.500 13.500 0 19M12 2.500c5.500 5.500 5.500 13.500 0 19"/>',
  cloud: '<path d="M7 19a4.700 4.700 0 0 1-.6-9.400 6 6 0 0 1 11.600 1A4.250 4.250 0 0 1 17.500 19z"/>',
  code: '<path d="M8 6.500 2.500 12 8 17.500M16 6.500l5.500 5.500-5.500 5.500M13.500 4.500l-3 15"/>',
};

const GLYPHS = Object.fromEntries(`
A 01110 10001 10001 11111 10001 10001 10001|B 11110 10001 10001 11110 10001 10001 11110
C 01111 10000 10000 10000 10000 10000 01111|D 11110 10001 10001 10001 10001 10001 11110
E 11111 10000 10000 11110 10000 10000 11111|F 11111 10000 10000 11110 10000 10000 10000
G 01111 10000 10000 10011 10001 10001 01111|H 10001 10001 10001 11111 10001 10001 10001
I 11111 00100 00100 00100 00100 00100 11111|J 00111 00010 00010 00010 00010 10010 01100
K 10001 10010 10100 11000 10100 10010 10001|L 10000 10000 10000 10000 10000 10000 11111
M 10001 11011 10101 10101 10001 10001 10001|N 10001 11001 10101 10101 10011 10001 10001
O 01110 10001 10001 10001 10001 10001 01110|P 11110 10001 10001 11110 10000 10000 10000
Q 01110 10001 10001 10001 10101 10010 01101|R 11110 10001 10001 11110 10100 10010 10001
S 01111 10000 10000 01110 00001 00001 11110|T 11111 00100 00100 00100 00100 00100 00100
U 10001 10001 10001 10001 10001 10001 01110|V 10001 10001 10001 10001 10001 01010 00100
W 10001 10001 10001 10101 10101 11011 10001|X 10001 10001 01010 00100 01010 10001 10001
Y 10001 10001 01010 00100 00100 00100 00100|Z 11111 00001 00010 00100 01000 10000 11111
0 01110 10001 10011 10101 11001 10001 01110|1 00100 01100 00100 00100 00100 00100 01110
2 01110 10001 00001 00110 01000 10000 11111|3 11110 00001 00001 01110 00001 00001 11110
4 10010 10010 10010 11111 00010 00010 00010|5 11111 10000 11110 00001 00001 10001 01110
6 01110 10000 11110 10001 10001 10001 01110|7 11111 00001 00010 00100 01000 01000 01000
8 01110 10001 10001 01110 10001 10001 01110|9 01110 10001 10001 01111 00001 00001 01110
- 00000 00000 00000 11111 00000 00000 00000`.trim().split(/[\n|]/).map((g) => [g[0], g.slice(2).split(' ')]));

// 20x20 pictures for the project cards, picked with "art" in config.json. Digits are shades, dots are empty.
const ART = {
  knight: `
.........4..........
........34.4........
........33344.......
.......3333344......
.....3333333344.....
....333133333344....
...33331333333344...
..333333333333344...
.3333333333333334...
.3323333333333334...
.33333332.3333334...
..3333...33333334...
........333333344...
.......3333333344...
......3333333344....
......3333333344....
.....44444444444....
......333333334.....
....4444444444444...
....4444444444444...`,
  pills: `
4444............4444
4..................4
4...222222222222...4
4...222222222222...4
....224422224422....
....244442244442....
....244442244442....
....224422224422....
....222222222222....
....222222222222....
....222222222222....
....222222222222....
....224422224422....
....244442244442....
....244442244442....
....224422224422....
4...222222222222...4
4...222222222222...4
4..................4
4444............4444`,
  document: `
...3333333333.......
...31111111133......
...311111111313.....
...3111111113113....
...31222222133333...
...31111111111113...
...31222222222213...
...31111111111113...
...31444444444413...
...31444444444413...
...31111111111113...
...31222222211113...
...31111111111113...
...31444444111113...
...31444444111113...
...31111111111113...
...31222222222113...
...31111111111113...
...33333333333333...
....................`,
  shirt: `
.........44.........
........4..4........
...........4........
.........44.........
.........4..........
.......444444.......
....333344443333....
...33333344333333...
..3333333333333333..
.333333333333333333.
.333323333333323333.
..33.2333333332.33..
.....2333333332.....
.....1111111111.....
.....2333333332.....
.....1111111111.....
.....2333333332.....
.....2333333332.....
.....2333333332.....
....................`,
};

// ---------- numbers ----------

function sampleData() {
  const end = Date.UTC(2026, 11, 26);
  const days = range(364).map((i) => {
    const count = Math.max(0, Math.round(rand('day', i) * 12 - 4 + (i > 200 && i < 224 ? 5 : 0)));
    return { date: new Date(end - (363 - i) * 864e5).toISOString().slice(0, 10), count, level: Math.min(4, Math.ceil(count / 3)) };
  });
  return {
    commits: 420, pullRequests: 36, issues: 12, stars: 8, repos: 24, followers: 10,
    languages: { Python: 46, TypeScript: 22, JavaScript: 14, Kotlin: 9, HTML: 6, CSS: 3 },
    totalContributions: days.reduce((s, d) => s + d.count, 0), days,
  };
}

function streaks(days) {
  const none = { length: 0 };
  let longest = none;
  let run = none;
  let current = none;
  days.forEach((d, i) => {
    if (d.count) {
      run = run.length ? { ...run, length: run.length + 1, to: d.date } : { length: 1, from: d.date, to: d.date, start: i };
      if (run.length > longest.length) longest = run;
      current = run;
    } else {
      run = none;
      if (i < days.length - 1) current = none; // today can still be empty without breaking a streak
    }
  });
  return { longest, current };
}

// Whole percents that always add up to 100. The five biggest languages, the rest as "Other".
function languageShares(languages) {
  const all = Object.entries(languages).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const total = all.reduce((s, [, v]) => s + v, 0);
  if (!total) return [];
  const list = all.length > 6 ? [...all.slice(0, 5), ['Other', all.slice(5).reduce((s, [, v]) => s + v, 0)]] : all;
  const shares = list.map(([name, v]) => ({ name, exact: (v / total) * 100, pct: Math.floor((v / total) * 100) }));
  let left = 100 - shares.reduce((s, l) => s + l.pct, 0);
  for (const l of [...shares].sort((a, b) => b.exact - b.pct - (a.exact - a.pct))) if (left-- > 0) l.pct++;
  return shares;
}

// ---------- photo ----------

const GRID = 40;

// 40x40 shades, 0 (darkest) to 6 (brightest); -1 is plain background.
async function photoShades() {
  const N = GRID * 4;
  const raw = async (size) =>
    (await sharp(read(config.photo)).rotate().flatten({ background: '#fff' }).resize(size, size, { fit: 'cover' }).removeAlpha().raw().toBuffer({ resolveWithObject: true })).data;
  const px = await raw(N);
  const at = (i) => [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // Flood in from the top and sides over anything close to that row's edge colour, following soft gradients.
  const bg = new Uint8Array(N * N);
  const queue = [];
  const median = (list) => [0, 1, 2].map((k) => list.map((p) => p[k]).sort((a, b) => a - b)[list.length >> 1]);
  const edge = range(N).map((y) => [0, N - 6].map((x) => median(range(6).map((i) => at(y * N + x + i)))));
  const isBg = (i, from) => {
    const [l, r] = edge[(i / N) | 0];
    const t = (i % N) / (N - 1);
    const off = dist(at(i), l.map((v, k) => v + (r[k] - v) * t));
    return off < 14 || (from !== undefined && off < 36 && dist(at(i), at(from)) < 3);
  };
  const push = (i, from) => { if (!bg[i] && isBg(i, from)) { bg[i] = 1; queue.push(i); } };
  for (const i of range(N)) { push(i); push(i * N); push(i * N + N - 1); }
  while (queue.length) {
    const i = queue.pop();
    const x = i % N;
    if (x) push(i - 1, i);
    if (x < N - 1) push(i + 1, i);
    if (i >= N) push(i - N, i);
    if (i < N * (N - 1)) push(i + N, i);
  }

  const cells = range(GRID * GRID).map((c) => {
    const [cx, cy] = [c % GRID, (c / GRID) | 0];
    let [light, solid] = [0, 0];
    for (const dy of range(4)) for (const dx of range(4)) {
      const i = (cy * 4 + dy) * N + cx * 4 + dx;
      if (bg[i]) continue;
      const [r, g, b] = at(i);
      light += 0.299 * r + 0.587 * g + 0.114 * b;
      solid++;
    }
    return solid >= 8 ? light / solid : -1;
  });
  // Drop specks: squares with almost no neighbours.
  const near = (c) => [-1, 1, -GRID, GRID].filter((d) => cells[c + d] >= 0).length;
  const clean = cells.map((v, c) => (v >= 0 && near(c) >= 2 ? v : -1));

  // Dark hair can blend into a dark background: close small gaps with hair above and below them.
  for (const x of range(GRID)) for (let y = 1; y < GRID / 2; y++) {
    const c = y * GRID + x;
    if (clean[c] >= 0 || clean[c - GRID] < 0) continue;
    const gap = range(5).find((d) => clean[c + d * GRID] >= 0);
    if (gap) for (const d of range(gap)) clean[c + d * GRID] = Math.min(clean[c - GRID], clean[c + gap * GRID]);
  }

  // Half plain brightness, half ranked, so all 7 shades get used whatever the exposure.
  const sorted = clean.filter((v) => v >= 0).sort((a, b) => a - b);
  const [lo, hi] = [sorted[Math.floor(sorted.length * 0.02)], sorted[Math.floor(sorted.length * 0.98)]];
  const out = clean.map((v) => {
    if (v < 0) return -1;
    const plain = Math.min(1, Math.max(0, (v - lo) / (hi - lo || 1)));
    const ranked = sorted.findIndex((s) => s >= v) / sorted.length;
    return Math.min(6, Math.floor((plain * 0.5 + ranked * 0.5) * 7));
  });
  // Outline squares that match none of their neighbours take a neighbour's shade.
  return out.map((v, c) => {
    const around = [-1, 1, -GRID, GRID].map((d) => out[c + d]).filter((o) => o >= 0).sort((a, b) => a - b);
    const odd = v >= 0 && around.length < 4 && around.length && around.every((o) => Math.abs(o - v) >= 2);
    return odd ? around[around.length >> 1] : v;
  });
}

// Darkest to brightest. Light mode runs from full squares to pale ones, dark mode the other way round.
function faceRamp(theme) {
  const s = palette[theme].squares;
  return theme === 'light'
    ? [mix(s[4], '#000000', 0.45), s[4], mix(s[4], s[3], 0.6), mix(s[3], s[2], 0.45), s[2], mix(s[2], s[1], 0.55), s[1]]
    : [mix(s[0], s[1], 0.55), s[1], s[2], mix(s[2], s[3], 0.6), mix(s[3], s[4], 0.45), s[4], mix(s[4], '#ffffff', 0.45)];
}

// ---------- the cards ----------

const data = isSample ? sampleData() : JSON.parse(fs.readFileSync(dataFile, 'utf8'));
const shades = await photoShades();
const stats = streaks(data.days);
const shares = languageShares(data.languages);
const sampleNote = isSample ? ' (sample data)' : '';

function header(theme) {
  const k = new Card('header', FULL, 420, theme, 14);
  const { c } = k;

  // Photo
  const pitch = 8.7;
  const ramp = faceRamp(theme);
  const groups = new Map();
  shades.forEach((shade, i) => {
    const [x, y] = [i % GRID, (i / GRID) | 0];
    const step = Math.floor(((x + GRID - y) / (2 * GRID)) * 34 + rand('photo', i) * 12);
    const group = groups.get(step) ?? groups.set(step, new Map()).get(step);
    const fill = shade < 0 ? c.squares[0] : ramp[shade];
    group.set(fill, [...(group.get(fill) ?? []), [36 + x * pitch, 36 + y * pitch]]);
  });
  for (const [step, fills] of [...groups].sort((a, b) => a[0] - b[0])) {
    k.add(`<g class="${k.show(0.1 + step * 0.055, '', 0.15)}" stroke-linejoin="round">${[...fills].map(([fill, list]) => k.squares(list, 7.3, fill)).join('')}</g>`);
  }

  // Name
  const letters = [...config.shortName.toUpperCase().slice(0, 8)];
  const left = 436;
  const wide = FULL - 40 - left;
  const cols = Math.max(35, letters.length * 6 - 1 + 4);
  const rows = 11;
  const p = wide / cols;
  const size = p * 0.84;
  const top = (420 - (rows * p + 92)) / 2;
  const inset = Math.floor((cols - (letters.length * 6 - 1)) / 2);
  const lit = new Set();
  letters.forEach((ch, l) => (GLYPHS[ch] ?? GLYPHS['-']).forEach((row, y) =>
    [...row].forEach((bit, x) => bit === '1' && lit.add(`${inset + l * 6 + x},${y + 2}`))));

  const base = range(cols).map(() => []);
  const noise = new Map();
  const name = [];
  for (const x of range(cols)) for (const y of range(rows)) {
    const pos = [left + x * p, top + y * p];
    base[x].push(pos);
    const level = Math.floor(rand('graph', x, y) ** 1.4 * 5);
    if (level) {
      const id = `${x},${level}`;
      noise.set(id, [...(noise.get(id) ?? []), pos]);
    }
    if (lit.has(`${x},${y}`)) name.push([x, y, pos]);
  }
  const wave = (x) => 2 + x * 0.045;
  base.forEach((list, x) => k.add(`<g class="${k.show(x * 0.02, '', 0.2)}" stroke-linejoin="round">${k.squares(list, size, c.squares[0])}</g>`));
  for (const [id, list] of noise) {
    const [x, level] = id.split(',').map(Number);
    k.add(`<g class="${k.flash(0.3 + x * 0.02 + level * 0.12, wave(x))}" stroke-linejoin="round">${k.squares(list, size, c.squares[level])}</g>`);
  }
  for (const [x, y, pos] of name) k.add(k.square(...pos, size, k.accent, k.show(wave(x) + y * 0.02)));

  // Light sweep, only over the name's squares
  k.defs.push(
    `<linearGradient id="glow"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".65"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`,
    `<clipPath id="name"><path d="${name.map(([, , [x, y]]) => `M${n(x)} ${n(y)}h${n(size)}v${n(size)}h-${n(size)}z`).join('')}"/></clipPath>`);
  const pct = (s) => `${n((s / k.period) * 100)}%`;
  const sweep = [4.2, 8.2].map((t) =>
    `${pct(t)}{opacity:0;transform:translateX(-220px)}${pct(t + 0.05)}{opacity:1;transform:translateX(-220px)}${pct(t + 1.6)}{opacity:1;transform:translateX(${n(wide)}px)}${pct(t + 1.65)}{opacity:0;transform:translateX(${n(wide)}px)}`).join('');
  k.add(`<g clip-path="url(#name)"><rect x="${left}" y="${n(top)}" width="220" height="${n(rows * p)}" fill="url(#glow)" class="off ${k.key(`0%{opacity:0;transform:translateX(-220px)}${sweep}100%{opacity:0;transform:translateX(-220px)}`)}"/></g>`);

  const roleSize = Math.min(25, Math.floor(wide / (config.role.length * CHAR)));
  const y = top + rows * p;
  k.add(
    k.text(left, y + 48, config.role, { size: roleSize, weight: 700, cls: k.fade(3.4) }),
    k.square(left, y + 71, 14, k.accent, k.show(3.6)),
    k.text(left + 26, y + 85, config.location, { size: 21, fill: c.muted, cls: k.fade(3.6) }));
  return [k, `${config.shortName}: ${config.role}. ${config.location}.`];
}

function about(theme) {
  const row = 84;
  const items = config.about;
  const k = new Card('about', FULL, 112 + items.length * row, theme);
  const { c } = k;
  k.add(
    k.text(PAD, 60, '$', { size: 24, weight: 700, fill: k.accent, cls: k.fade(0) }),
    k.text(PAD + 30, 60, 'git log --graph', { size: 24, weight: 700, cls: k.fade(0) }));
  const x = PAD + 1;
  const y0 = 112;
  const when = (i) => 0.5 + i * 0.6;
  // Branch line: small squares from one commit to the next
  for (const i of range(items.length - 1)) for (const j of range(6)) {
    k.add(k.square(x + 7, y0 + i * row + 27 + j * 9.5, 6, c.squares[2], k.show(when(i) + 0.15 + j * 0.07)));
  }
  items.forEach(({ message, date }, i) => {
    const y = y0 + i * row;
    const id = hash(message).toString(16).padStart(8, '0').slice(0, 7);
    const cls = k.fade(when(i) + 0.1);
    k.add(
      k.square(x, y, 20, i ? c.squares[3] : k.accent, k.show(when(i))),
      k.text(PAD + 48, y + 17, id, { size: 20, fill: k.accent, cls }),
      k.text(FULL - PAD, y + 17, date, { size: 20, fill: c.muted, anchor: 'end', cls }),
      k.text(PAD + 48, y + 49, clip(message, 70), { size: 26, weight: i ? 400 : 700, cls }));
    if (!i) k.add(k.text(PAD + 48 + textWidth(id, 20) + 16, y + 17, '(HEAD -> main)', { size: 20, weight: 700, cls }));
  });
  return [k, `About me, as a git log. ${items.map((i) => `${i.message} (${i.date})`).join('. ')}.`];
}

function stack(theme) {
  const tools = config.stack.slice(0, 16);
  const gap = 16;
  const tile = (FULL - PAD * 2 - gap * 7) / 8;
  const rows = Math.ceil(tools.length / 8);
  const k = new Card('stack', FULL, 92 + rows * (tile + gap) - gap + PAD, theme);
  k.height = Math.round(k.height);
  k.heading('Stack');
  tools.forEach((tool, i) => {
    const x = PAD + (i % 8) * (tile + gap);
    const y = 92 + Math.floor(i / 8) * (tile + gap);
    const size = Math.min(17, Math.floor((tile - 8) / (tool.name.length * CHAR)));
    k.add(`<g class="${k.show(0.3 + i * 0.13, 'transform:scaleX(0)', 0.45, 'cubic-bezier(.3,1.3,.5,1)')}">` +
      `<rect x="${n(x)}" y="${n(y)}" width="${n(tile)}" height="${n(tile)}" rx="14" fill="${k.c.squares[0]}"/>` +
      k.icon(tool.icon, x + tile / 2 - 24, y + 25, 48, k.accent) +
      k.text(x + tile / 2, y + tile - 21, tool.name, { size, anchor: 'middle' }) + '</g>');
  });
  return [k, `Stack: ${tools.map((t) => t.name).join(', ')}.`];
}

function statsCard(theme) {
  const k = new Card('stats', HALF, 430, theme);
  k.heading('Stats', 'log scale');
  k.sampleTag();
  const items = [['Commits', data.commits], ['PRs', data.pullRequests], ['Issues', data.issues], ['Stars', data.stars], ['Repos', data.repos]];
  const max = Math.max(1, ...items.map(([, v]) => v));
  const step = (HALF - PAD * 2) / items.length;
  const p = 24;
  const floor = 368;
  items.forEach(([label, value], i) => {
    const mid = PAD + step * (i + 0.5);
    const height = value ? Math.max(1, Math.round((Math.log10(value + 1) / Math.log10(max + 1)) * 9)) : 0;
    for (const row of range(Math.max(1, height))) for (const col of range(3)) {
      const fill = height ? k.c.squares[Math.min(4, 1 + Math.floor((row / 9) * 4))] : k.c.squares[0];
      k.add(k.square(mid - 34 + col * p, floor - (row + 1) * p, 20, fill,
        k.show(0.3 + i * 0.12 + row * 0.16 + col * 0.05, 'transform:translateY(-70px)', 0.4, 'cubic-bezier(.4,0,.7,1.25)')));
    }
    k.add(
      k.text(mid, floor - Math.max(1, height) * p - 14, fmt(value), { size: 24, weight: 700, anchor: 'middle', cls: k.fade(0.7 + i * 0.12 + height * 0.16) }),
      k.text(mid, floor + 26, label, { size: 18, fill: k.c.muted, anchor: 'middle', cls: k.fade(0.2 + i * 0.1) }));
  });
  return [k, `GitHub stats${sampleNote}: ${plural(data.commits, 'commit')}, ${plural(data.pullRequests, 'pull request')}, ${plural(data.issues, 'issue')}, ${plural(data.stars, 'star')}, ${plural(data.repos, 'repo')}.`];
}

function languages(theme) {
  const k = new Card('languages', HALF, 430, theme);
  const s = k.c.squares;
  k.heading('Languages');
  k.sampleTag();
  const strong = theme === 'dark' ? [s[4], s[3], s[2], s[1]] : [s[4], s[3], s[2], s[1]];
  const fills = [strong[0], strong[1], mix(strong[1], strong[2], 0.55), strong[2], strong[3], mix(k.c.muted, k.c.card, 0.45)];
  const p = 28.5;
  const cells = shares.flatMap((l, i) => Array(l.pct).fill(i));
  for (const i of range(100)) {
    const [x, y] = [PAD + (i % 10) * p, 100 + Math.floor(i / 10) * p];
    k.add(k.square(x, y, 24.5, s[0], k.fade(0)));
    if (cells[i] !== undefined) k.add(k.square(x, y, 24.5, fills[cells[i]], k.show(0.3 + i * 0.03)));
  }
  const left = PAD + 10 * p + 22;
  shares.forEach((l, i) => {
    const y = 104 + i * 47;
    const cls = k.fade(0.4 + i * 0.4);
    k.add(
      k.square(left, y, 18, fills[i], cls),
      k.text(left + 28, y + 15, clip(l.name, 16), { size: 17, cls }),
      k.text(HALF - PAD, y + 15, l.pct ? `${l.pct}%` : '<1%', { size: 18, weight: 700, anchor: 'end', cls }));
  });
  if (!shares.length) k.add(k.text(left, 119, 'No code yet', { size: 18, fill: k.c.muted }));
  return [k, `Languages by code size${sampleNote}: ${shares.map((l) => `${l.name} ${l.pct || 'under 1'}%`).join(', ')}.`];
}

function streak(theme) {
  const k = new Card('streak', FULL, 350, theme, 14);
  const { c } = k;
  const { longest, current } = stats;
  k.heading('Contributions', 'last 12 months');
  k.sampleTag();
  const p = 16.2;
  const [left, top] = [PAD, 134];
  const offset = parseDay(data.days[0].date).getUTCDay();
  const spot = (i) => [left + Math.floor((i + offset) / 7) * p, top + ((i + offset) % 7) * p];
  let lastLabel = -99;
  data.days.forEach((d, i) => {
    const [x, y] = spot(i);
    const col = Math.floor((i + offset) / 7);
    k.add(k.square(x, y, 13.4, c.squares[d.level], k.show(0.2 + col * 0.03 + ((i + offset) % 7) * 0.03)));
    if (d.date.endsWith('-01') && x - lastLabel > 48 && x < left + 51 * p) {
      lastLabel = x;
      k.add(k.text(x, top - 13, day(d.date).slice(0, 3), { size: 16, fill: c.muted, cls: k.fade(0.2 + col * 0.03) }));
    }
  });
  // Longest streak: ring its days one at a time
  const pace = Math.min(0.12, 3 / (longest.length || 1));
  for (const i of range(longest.length)) {
    const [x, y] = spot(longest.start + i);
    k.add(k.square(x - 0.4, y - 0.4, 14.2, c.squares[data.days[longest.start + i].level],
      k.show(2.4 + i * pace, 'transform:scale(2.2)', 0.4, 'ease-out'), ` stroke="${c.text}" stroke-width="2.4"`));
  }
  const ky = top + 7 * p + 26;
  k.add(k.text(left, ky + 13, 'Less', { size: 16, fill: c.muted, cls: k.fade(1.6) }));
  range(5).forEach((l) => k.add(k.square(left + 48 + l * 18, ky, 13.4, c.squares[l], k.show(1.6 + l * 0.06))));
  k.add(k.text(left + 146, ky + 13, 'More', { size: 16, fill: c.muted, cls: k.fade(1.9) }));
  if (longest.length) k.add(
    k.square(left + 216, ky, 13.4, c.squares[0], k.show(2.2), ` stroke="${c.text}" stroke-width="2.4"`),
    k.text(left + 240, ky + 13, 'Longest streak', { size: 16, fill: c.muted, cls: k.fade(2.2) }));

  const sx = left + 53 * p + 44;
  const first = data.days[0].date;
  const last = data.days.at(-1).date;
  [
    [fmt(data.totalContributions), 'contributions', `${day(first, true)} - ${day(last, true)}`],
    [plural(current.length, 'day'), 'current streak', span(current)],
    [plural(longest.length, 'day'), 'longest streak', span(longest)],
  ].forEach(([value, label, dates], i) => {
    const y = 116 + i * 78;
    const cls = k.fade(0.5 + i * 0.35);
    k.add(
      k.text(sx, y, value, { size: 28, weight: 700, fill: i === 2 ? k.accent : c.text, cls }),
      k.text(sx + textWidth(value, 28) + 12, y, label, { size: 16, cls }),
      k.text(sx, y + 26, dates, { size: 16, fill: c.muted, cls }));
  });
  return [k, `Contribution graph${sampleNote}: ${plural(data.totalContributions, 'contribution')} in the last 12 months. Current streak ${plural(current.length, 'day')}, longest streak ${plural(longest.length, 'day')}${longest.length ? ` (${span(longest)})` : ''}.`];
}

function projectsHeading(theme) {
  const k = new Card('projects', FULL, 100, theme);
  k.heading('Projects');
  const p = 18;
  const x0 = PAD + textWidth('Projects', 28) + 32;
  const cols = Math.floor((FULL - PAD - x0) / p);
  for (const x of range(cols)) for (const y of range(3)) {
    const level = Math.floor(rand('projects', x, y) * 5 * (0.25 + (x / cols) * 0.75));
    k.add(k.square(FULL - PAD - (cols - x) * p + 3, 24 + y * p, 15, k.c.squares[level], k.show(0.1 + x * 0.03 + y * 0.05)));
  }
  return [k, 'Projects'];
}

function project(theme, item, i) {
  const k = new Card(`project-${i + 1}`, HALF, 304, theme);
  const { c } = k;
  // The picture; without one, a mirrored pattern made from the repo name
  const rows = ART[item.art]?.trim().split('\n');
  const p = 9;
  const left = HALF - PAD - 20 * p + 1;
  for (const y of range(20)) for (const x of range(20)) {
    const seed = rand(item.name, Math.min(x, 19 - x) >> 1, y >> 1);
    const level = rows ? Number(rows[y][x]) || 0 : seed > 0.5 ? 1 + Math.floor((seed - 0.5) * 8) : 0;
    k.add(k.square(left + x * p, 36 + y * p, 7.8, c.squares[level], k.show(0.2 + (x + y) * 0.05)));
  }
  const room = left - PAD - 22;
  const size = Math.min(28, Math.floor(room / (item.name.length * CHAR)));
  k.add(k.text(PAD, 62, item.name, { size, weight: 700, cls: k.fade(0.1) }));
  wrap(item.description, Math.floor(room / (20 * CHAR)), 4).forEach((line, l) => k.add(k.text(PAD, 102 + l * 29, line, { size: 20, fill: c.muted, cls: k.fade(0.3 + l * 0.15) })));
  k.add(
    k.square(PAD, 244, 16, k.accent, k.show(0.8)),
    k.text(PAD + 26, 258, item.language, { size: 18, cls: k.fade(0.8) }));
  let x = PAD + 26 + textWidth(item.language, 18) + 22;
  item.tags.slice(0, 3).forEach((tag, t) => {
    const w = textWidth(tag, 16) + 22;
    if (x + w > HALF - PAD + 8) return;
    k.add(`<g class="${k.show(1 + t * 0.15)}"><rect x="${n(x)}" y="237" width="${n(w)}" height="31" rx="7" fill="${c.squares[0]}"/>${k.text(x + w / 2, 258, tag, { size: 16, anchor: 'middle' })}</g>`);
    x += w + 9;
  });
  return [k, `${item.name}: ${item.description} ${item.language}. ${item.tags.join(', ')}.`];
}

function link(theme, item, i) {
  const k = new Card(`link-${i + 1}`, 300, 96, theme, 10);
  const size = 24;
  const x = (300 - (32 + 16 + textWidth(item.label, size))) / 2;
  k.add(
    `<g class="${k.show(0.2 + i * 0.15)}">${k.icon(item.icon, x, 25, 32, k.accent)}</g>`,
    k.text(x + 48, 49, item.label, { size, weight: 700, cls: k.fade(0.35 + i * 0.15) }));
  for (const s of range(14)) k.add(k.square(300 / 2 - 14 * 6 + s * 12 + 1, 72, 9, k.c.squares[1 + Math.floor((s / 14) * 4)], k.show(0.4 + i * 0.15 + s * 0.06)));
  return [k, item.label];
}

function footer(theme) {
  const k = new Card('footer', FULL, 176, theme);
  const { c } = k;
  k.add(k.text(PAD, 58, '$', { size: 24, weight: 700, fill: k.accent, cls: k.fade(0) }));
  [...'git push origin main'].forEach((ch, i) => ch !== ' ' &&
    k.add(k.text(PAD + 30 + i * 24 * CHAR, 58, ch, { size: 24, weight: 700, cls: k.show(0.2 + i * 0.05, '', 0.05) })));
  const count = 54;
  const p = (FULL - PAD * 2 + 4) / count;
  for (const i of range(count)) {
    const x = PAD + i * p;
    k.add(
      k.square(x, 80, p - 4, c.squares[0], k.fade(0.2)),
      k.square(x, 80, p - 4, c.squares[1 + Math.floor((i / count) * 4)], k.show(1.3 + i * 0.035)));
  }
  k.add(k.text(PAD, 142, 'Everything up-to-date', { size: 22, fill: c.muted, cls: k.fade(3.4) }));
  return [k, 'git push origin main. Everything up-to-date.'];
}

// ---------- write files ----------

const projects = config.projects.map((p, i) => ({ draw: (t) => project(t, p, i), url: p.link }));
// A link with an empty url is left out.
const links = config.links.filter((l) => l.url).map((l, i) => ({ draw: (t) => link(t, l, i), url: l.url }));
const pairs = range(Math.ceil(projects.length / 2)).map((i) => projects.slice(i * 2, i * 2 + 2));
const layout = [
  ['100%', [{ draw: header }]],
  ['100%', [{ draw: about }]],
  ['100%', [{ draw: stack }]],
  ['49%', [{ draw: statsCard }, { draw: languages }]],
  ['100%', [{ draw: streak }]],
  ['100%', [{ draw: projectsHeading }]],
  ...pairs.map((pair) => ['49%', pair]),
  ['23%', links],
  ['100%', [{ draw: footer }]],
];

const out = new URL('cards/', here);
fs.mkdirSync(out, { recursive: true });
for (const file of fs.readdirSync(out)) if (file.endsWith('.svg')) fs.unlinkSync(new URL(file, out));

let count = 0;
const readme = [];
for (const [width, cards] of layout) {
  const row = [];
  for (const { draw, url } of cards) {
    let name;
    let alt;
    for (const theme of ['light', 'dark']) {
      const [card, label] = draw(theme);
      [name, alt] = [card.name, label];
      fs.writeFileSync(new URL(`${name}-${theme}.svg`, out), await card.svg(label));
      count++;
    }
    const picture = `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg">` +
      `<img src="profile/cards/${name}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;
    row.push(url ? `<a href="${esc(url)}">${picture}</a>` : picture);
  }
  readme.push(`<p align="center">\n${row.join('\n')}\n</p>\n`);
}
fs.writeFileSync(new URL('../README.md', here), readme.join('\n'));
console.log(`${count} cards written${isSample ? ' with sample data' : ''}.`);
