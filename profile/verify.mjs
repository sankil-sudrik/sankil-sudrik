// Checks every card: well-formed, self-contained, animated with a still fallback. Also checks README.md.
import fs from 'node:fs';
import sharp from 'sharp';

const cards = new URL('./cards/', import.meta.url);
const readme = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const files = fs.readdirSync(cards).filter((f) => f.endsWith('.svg'));
const problems = [];
const bad = (file, why) => problems.push(`${file}: ${why}`);

await Promise.all(files.map(async (file) => {
  const svg = fs.readFileSync(new URL(file, cards), 'utf8');
  // librsvg parses strict XML, so malformed markup throws here.
  try {
    const { width, height } = await sharp(Buffer.from(svg)).metadata();
    const [, w, h] = svg.match(/^<svg[^>]* width="(\d+)" height="(\d+)"/) ?? [];
    if (+w !== width || +h !== height) bad(file, 'size mismatch');
    await sharp(Buffer.from(svg)).resize(64).png().toBuffer();
  } catch (e) { bad(file, e.message); }
  if (/<script|<foreignObject|\son\w+=|:hover/i.test(svg)) bad(file, 'script or hover');
  if (/(href|src)="(?!#)|url\((?!#|data:)|@import/i.test(svg)) bad(file, 'outside reference');
  if (/NaN|undefined|Infinity/.test(svg.replace(/base64,[^)]*/g, ''))) bad(file, 'broken value');
  if (!svg.includes('@media (prefers-reduced-motion:no-preference)')) bad(file, 'no reduced-motion guard');
  const defined = new Set([...svg.matchAll(/@keyframes (\w+)/g)].map((m) => m[1]));
  for (const [, k] of svg.matchAll(/animation:(\w+)/g)) if (!defined.has(k)) bad(file, `missing keyframes ${k}`);
  if (!readme.includes(`profile/cards/${file}`)) bad(file, 'not used in README.md');
}));
for (const [, f] of readme.matchAll(/profile\/cards\/([\w-]+\.svg)/g)) if (!files.includes(f)) bad('README.md', `missing ${f}`);
for (const [img] of readme.matchAll(/<img [^>]*>/g)) if (!/alt="[^"]+"/.test(img)) bad('README.md', 'image without alt text');

if (!files.length) bad('cards', 'none found');
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`${files.length} cards OK.`);
