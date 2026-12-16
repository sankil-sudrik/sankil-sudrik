import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';

const ICON_MAP = {
  javascript: 'siJavascript',
  typescript: 'siTypescript',
  nodejs: 'siNodedotjs',
  react: 'siReact',
  vue: 'siVuedotjs',
  tailwindcss: 'siTailwindcss',
  postgresql: 'siPostgresql',
  docker: 'siDocker',
  git: 'siGit',
  'github-actions': 'siGithubactions',
  webpack: 'siWebpack',
  vite: 'siVite',
  jest: 'siJest',
  playwright: 'siPlaywright',
  prisma: 'siPrisma',
  graphql: 'siGraphql',
  rust: 'siRust'
};

function getIcon(name) {
  const iconName = ICON_MAP[name.toLowerCase()];
  if (iconName && simpleIcons[iconName]) {
    return simpleIcons[iconName];
  }
  return null;
}

const CONFIG_PATH = path.resolve('profile/config.json');
const DATA_PATH = path.resolve('profile/data/github.json');
const CARDS_DIR = path.resolve('profile/cards');
const README_PATH = path.resolve('README.md');

const CARD_WIDTH_FULL = 1280;
const CARD_WIDTH_HALF = 630;
const CARD_HEIGHT_HEADER = 420;
const CARD_HEIGHT_ABOUT = 520;
const CARD_HEIGHT_STACK = 280;
const CARD_HEIGHT_STATS = 320;
const CARD_HEIGHT_LANGS = 500;
const CARD_HEIGHT_STREAK = 500;
const CARD_HEIGHT_PROJECT = 380;
const CARD_HEIGHT_LINKS = 120;
const CARD_HEIGHT_FOOTER = 160;

const SQUARE_SIZE = 10;
const SQUARE_GAP = 2;

const COLORS = {
  light: {
    cardBg: '#FBF3EC',
    border: '#EAD3CC',
    text: '#1E0B0C',
    textSecondary: '#7A5E5A',
    squares: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'],
    emptySquare: '#F1E2DD'
  },
  dark: {
    cardBg: '#140A0B',
    border: '#2E1A1C',
    text: '#FBF3EC',
    textSecondary: '#A98F8B',
    squares: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'],
    emptySquare: '#24100F'
  }
};

const ANIMATION_DURATION = 12;
const ANIMATION_HOLD = 8;
const ANIMATION_CLEAR = 2;
const TOTAL_CYCLE = ANIMATION_DURATION + ANIMATION_HOLD + ANIMATION_CLEAR;

let config;
let githubData;

function lerpColor(c1, c2, t) {
  const r1 = parseInt(c1.slice(1, 3), 16);
  const g1 = parseInt(c1.slice(3, 5), 16);
  const b1 = parseInt(c1.slice(5, 7), 16);
  const r2 = parseInt(c2.slice(1, 3), 16);
  const g2 = parseInt(c2.slice(3, 5), 16);
  const b2 = parseInt(c2.slice(5, 7), 16);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function getColorForCount(count, theme) {
  const squares = COLORS[theme].squares;
  if (count === 0) return COLORS[theme].emptySquare;
  const idx = Math.min(Math.floor(Math.log10(count + 1) * 1.5), squares.length - 1);
  return squares[idx];
}

function makeKeyframes(buildDuration, holdDuration, clearDelay) {
  const buildPct = (buildDuration / TOTAL_CYCLE) * 100;
  const holdPct = ((buildDuration + holdDuration) / TOTAL_CYCLE) * 100;
  return `
    @keyframes build {
      0% { opacity: 0; transform: scale(0.5); }
      ${buildPct}% { opacity: 1; transform: scale(1); }
      ${holdPct}% { opacity: 1; transform: scale(1); }
      100% { opacity: 1; transform: scale(1); }
    }
    @keyframes fadeIn {
      0% { opacity: 0; }
      ${buildPct}% { opacity: 1; }
      ${holdPct}% { opacity: 1; }
      100% { opacity: 1; }
    }
  `;
}

function makeReducedMotionKeyframes() {
  return `
    @media (prefers-reduced-motion: reduce) {
      .animated { animation: none !important; opacity: 1 !important; transform: none !important; }
      .delayed { animation: none !important; opacity: 1 !important; }
    }
  `;
}

function getSvgHeader(width, height, theme) {
  const c = COLORS[theme];
  const cycle = (12 + Math.random() * 2).toFixed(1);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="title desc">
  <title id="title">GitHub Profile Card</title>
  <desc id="desc">Animated profile card</desc>
  <defs>
    <style><![CDATA[
      ${makeKeyframes(ANIMATION_DURATION, ANIMATION_HOLD, ANIMATION_CLEAR)}
      ${makeReducedMotionKeyframes()}
      .square { animation: build ${cycle}s cubic-bezier(0.4, 0, 0.2, 1) infinite; transform-origin: center; }
      .text-square { animation: fadeIn ${cycle}s ease-out infinite; }
      .sweep { animation: sweep ${cycle}s linear infinite; }
      @keyframes sweep {
        0% { opacity: 0; }
        ${(ANIMATION_DURATION / TOTAL_CYCLE) * 100}% { opacity: 1; }
        ${((ANIMATION_DURATION + ANIMATION_HOLD) / TOTAL_CYCLE) * 100}% { opacity: 1; }
        100% { opacity: 0; }
      }
    ]]></style>
  </defs>
  <rect width="${width}" height="${height}" rx="16" fill="${c.cardBg}" stroke="${c.border}" stroke-width="2"/>
`;
}

function getSvgFooter() {
  return '</svg>';
}

const PIXEL_FONT = {
  charWidth: 5,
  charHeight: 7,
  spacing: 1,
  minSize: 4
};

const GLYPHS = {
  'A': [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  'B': [0b11110, 0b10001, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
  'C': [0b01110, 0b10001, 0b10000, 0b10000, 0b10000, 0b10001, 0b01110],
  'D': [0b11110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b11110],
  'E': [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
  'F': [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
  'G': [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b10001, 0b01110],
  'H': [0b10001, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  'I': [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b11111],
  'J': [0b11111, 0b00010, 0b00010, 0b00010, 0b00010, 0b10010, 0b01100],
  'K': [0b10001, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010, 0b10001],
  'L': [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
  'M': [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001, 0b10001],
  'N': [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
  'O': [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  'P': [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
  'Q': [0b01110, 0b10001, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
  'R': [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
  'S': [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
  'T': [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
  'U': [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  'V': [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
  'W': [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b11011, 0b10001],
  'X': [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
  'Y': [0b10001, 0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
  'Z': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
  '0': [0b01110, 0b10011, 0b10101, 0b10101, 0b11001, 0b10001, 0b01110],
  '1': [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  '2': [0b01110, 0b10001, 0b00001, 0b00010, 0b00100, 0b01000, 0b11111],
  '3': [0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
  '4': [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  '5': [0b11111, 0b10000, 0b10000, 0b11110, 0b00001, 0b00001, 0b11110],
  '6': [0b01110, 0b10000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
  '7': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  '8': [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  '9': [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00010, 0b01100],
  ' ': [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000],
  '-': [0b00000, 0b00000, 0b00000, 0b01110, 0b00000, 0b00000, 0b00000],
  '.': [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b01100],
  '(': [0b00110, 0b01000, 0b01000, 0b01000, 0b01000, 0b01000, 0b00110],
  ')': [0b01100, 0b00010, 0b00010, 0b00010, 0b00010, 0b00010, 0b01100],
  '>': [0b00001, 0b00010, 0b00100, 0b01000, 0b00100, 0b00010, 0b00001],
};

function measureText(text, size) {
  const chars = text.length;
  const charW = size * PIXEL_FONT.charWidth;
  const spacing = size * PIXEL_FONT.spacing;
  return chars * charW + Math.max(0, chars - 1) * spacing;
}

function measureTextHeight(size, lines = 1) {
  const charH = size * PIXEL_FONT.charHeight;
  const spacing = size * PIXEL_FONT.spacing;
  return lines * charH + Math.max(0, lines - 1) * spacing;
}

function fitText(text, maxWidth, maxSize, minSize = PIXEL_FONT.minSize) {
  for (let size = maxSize; size >= minSize; size--) {
    if (measureText(text, size) <= maxWidth) {
      return { text, size, width: measureText(text, size) };
    }
  }
  // Truncate with ellipsis at minSize
  let truncated = text;
  while (measureText(truncated + '...', minSize) > maxWidth && truncated.length > 1) {
    truncated = truncated.slice(0, -1);
  }
  return { text: truncated + '...', size: minSize, width: measureText(truncated + '...', minSize) };
}

function wrapText(text, maxWidth, maxSize, minSize = PIXEL_FONT.minSize) {
  const words = text.split(' ');
  const lines = [];
  let currentLine = '';

  for (const word of words) {
    const testLine = currentLine ? currentLine + ' ' + word : word;
    const fitted = fitText(testLine, maxWidth, maxSize, minSize);
    if (fitted.text !== testLine) {
      if (currentLine) {
        lines.push(fitText(currentLine, maxWidth, maxSize, minSize));
      }
      currentLine = word;
    } else {
      currentLine = testLine;
    }
  }
  if (currentLine) {
    lines.push(fitText(currentLine, maxWidth, maxSize, minSize));
  }
  return lines;
}

function drawPixelFontText(svgParts, text, x, y, size, theme, className = 'text-square', delay = 0) {
  const c = COLORS[theme];
  const charWidth = size * PIXEL_FONT.charWidth;
  const charHeight = size * PIXEL_FONT.charHeight;
  const spacing = size * PIXEL_FONT.spacing;

  let charX = x;
  for (const char of text.toUpperCase()) {
    const glyph = GLYPHS[char] || GLYPHS[' '];
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row];
      for (let col = 0; col < 5; col++) {
        if (bits & (1 << (4 - col))) {
          const sqX = charX + col * size;
          const sqY = y + row * size;
          const charDelay = delay + (charX - x) * 0.02 + row * 0.01 + col * 0.01;
          svgParts.push(`<rect x="${sqX}" y="${sqY}" width="${size}" height="${size}" fill="${c.text}" class="${className}" style="animation-delay: ${charDelay.toFixed(2)}s"/>`);
        }
      }
    }
    charX += charWidth + spacing;
  }
}

function drawWrappedText(svgParts, text, x, y, maxWidth, maxSize, theme, className = 'text-square', delay = 0, lineHeight = 1.4) {
  const lines = wrapText(text, maxWidth, maxSize);
  let currentY = y;
  for (let i = 0; i < lines.length; i++) {
    const { text: lineText, size } = lines[i];
    drawPixelFontText(svgParts, lineText, x, currentY, size, theme, className, delay + i * 0.1);
    currentY += size * PIXEL_FONT.charHeight * lineHeight;
  }
  return currentY;
}

async function renderHeaderCard(theme) {
  const c = COLORS[theme];
  const width = CARD_WIDTH_FULL;
  const height = CARD_HEIGHT_HEADER;
  const parts = [getSvgHeader(width, height, theme)];

  // Photo grid (40x40 squares) - left side
  const photoSize = 40;
  const squareSize = 8;
  const photoX = 40;
  const photoY = 40;

  try {
    const photoPath = path.resolve(config.photoPath);
    if (fs.existsSync(photoPath)) {
      const image = sharp(photoPath);
      const metadata = await image.metadata();
      const resized = await image.resize(photoSize, photoSize, { fit: 'cover' }).raw().toBuffer();

      for (let row = 0; row < photoSize; row++) {
        for (let col = 0; col < photoSize; col++) {
          const idx = (row * photoSize + col) * 3;
          const r = resized[idx];
          const g = resized[idx + 1];
          const b = resized[idx + 2];
          const brightness = (r + g + b) / 3 / 255;

          let colorIdx;
          if (theme === 'light') {
            colorIdx = Math.floor(brightness * (c.squares.length - 1));
          } else {
            colorIdx = Math.floor((1 - brightness) * (c.squares.length - 1));
          }
          colorIdx = Math.max(0, Math.min(colorIdx, c.squares.length - 1));

          const delay = (row * photoSize + col) * 0.005;
          parts.push(`<rect x="${photoX + col * squareSize}" y="${photoY + row * squareSize}" width="${squareSize}" height="${squareSize}" rx="1" fill="${c.squares[colorIdx]}" class="square" style="animation-delay: ${delay.toFixed(3)}s"/>`);
        }
      }
    } else {
      // Placeholder grid
      for (let row = 0; row < photoSize; row++) {
        for (let col = 0; col < photoSize; col++) {
          const delay = (row * photoSize + col) * 0.005;
          parts.push(`<rect x="${photoX + col * squareSize}" y="${photoY + row * squareSize}" width="${squareSize}" height="${squareSize}" rx="1" fill="${c.emptySquare}" class="square" style="animation-delay: ${delay.toFixed(3)}s"/>`);
        }
      }
    }
  } catch {
    for (let row = 0; row < photoSize; row++) {
      for (let col = 0; col < photoSize; col++) {
        const delay = (row * photoSize + col) * 0.005;
        parts.push(`<rect x="${photoX + col * squareSize}" y="${photoY + row * squareSize}" width="${squareSize}" height="${squareSize}" rx="1" fill="${c.emptySquare}" class="square" style="animation-delay: ${delay.toFixed(3)}s"/>`);
      }
    }
  }

  // Name in pixel font - right side
  const nameX = 480;
  const nameY = 100;
  const textAreaWidth = width - nameX - 40;

  drawPixelFontText(parts, config.shortName, nameX, nameY, 12, theme, 'text-square', 0.5);

  // Role and location - wrapped to fit
  const roleY = nameY + 12 * PIXEL_FONT.charHeight + 30;
  drawWrappedText(parts, config.role, nameX, roleY, textAreaWidth, 6, theme, 'text-square', 1.5);
  const locationY = roleY + 6 * PIXEL_FONT.charHeight * 1.4 + 20;
  drawWrappedText(parts, config.location, nameX, locationY, textAreaWidth, 5, theme, 'text-square', 1.7);

  // Contribution graph background (random)
  const graphX = 480;
  const graphY = locationY + 30;
  const graphCols = 52;
  const graphRows = 7;
  for (let w = 0; w < graphCols; w++) {
    for (let d = 0; d < graphRows; d++) {
      const delay = (w * graphRows + d) * 0.01;
      const intensity = Math.random();
      const colorIdx = Math.floor(intensity * (c.squares.length - 1));
      parts.push(`<rect x="${graphX + w * 10}" y="${graphY + d * 10}" width="8" height="8" rx="1" fill="${c.squares[colorIdx]}" class="square" style="animation-delay: ${delay.toFixed(3)}s"/>`);
    }
  }

  parts.push(getSvgFooter());
  return parts.join('\n');
}

async function renderAboutCard(theme) {
  const c = COLORS[theme];
  const width = CARD_WIDTH_FULL;
  const height = CARD_HEIGHT_ABOUT;
  const parts = [getSvgHeader(width, height, theme)];

  const commits = [
    { msg: config.about[0], date: new Date().toISOString().split('T')[0], head: true },
    { msg: config.about[1], date: new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0] },
    { msg: config.about[2], date: new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0] },
    { msg: config.about[3], date: new Date('2024-01-15').toISOString().split('T')[0] }
  ];

  const startX = 40;
  const startY = 40;
  const hashX = startX + 20;
  const msgX = hashX + 7 * 6 + 10;
  const dateX = width - 140;
  const msgMaxWidth = dateX - msgX - 20;
  let currentY = startY;
  const lineSpacing = 1.5;

  commits.forEach((commit, i) => {
    const hash = hashString(commit.msg + commit.date).toString(16).substring(0, 7);
    const delay = i * 0.3;

    // Branch line
    if (i < commits.length - 1) {
      const nextY = currentY + 6 * PIXEL_FONT.charHeight * lineSpacing + 20;
      parts.push(`<line x1="${startX + 5}" y1="${currentY + 15}" x2="${startX + 5}" y2="${nextY - 5}" stroke="${c.textSecondary}" stroke-width="2" stroke-dasharray="4,4" class="square" style="animation-delay: ${delay}s"/>`);
    }

    // Commit dot
    parts.push(`<circle cx="${startX + 5}" cy="${currentY + 15}" r="5" fill="${c.text}" class="square" style="animation-delay: ${delay}s"/>`);

    // Hash
    drawPixelFontText(parts, hash, hashX, currentY, 6, theme, 'text-square', delay + 0.1);

    // Message - wrapped
    const afterMsgY = drawWrappedText(parts, commit.msg, msgX, currentY, msgMaxWidth, 5, theme, 'text-square', delay + 0.15);

    // Date - fit within available space
    const dateFitted = fitText(commit.date, width - dateX - 10, 5);
    drawPixelFontText(parts, dateFitted.text, dateX, currentY, dateFitted.size, theme, 'text-square', delay + 0.2);

    // HEAD
    if (commit.head) {
      drawPixelFontText(parts, '(HEAD -> main)', msgX, afterMsgY + 5, 5, theme, 'text-square', delay + 0.25);
    }

    currentY = afterMsgY + 20;
  });

  parts.push(getSvgFooter());
  return parts.join('\n');
}

async function renderStackCard(theme) {
  const c = COLORS[theme];
  const width = CARD_WIDTH_FULL;
  const height = CARD_HEIGHT_STACK;
  const parts = [getSvgHeader(width, height, theme)];

  const tilesPerRow = 8;
  const tileSize = 60;
  const tileGap = 16;
  const startX = 40;
  const startY = 40;

  for (let i = 0; i < config.stack.length; i++) {
    const tool = config.stack[i];
    const row = Math.floor(i / tilesPerRow);
    const col = i % tilesPerRow;
    const x = startX + col * (tileSize + tileGap);
    const y = startY + row * (tileSize + tileGap);
    const delay = i * 0.08;

    // Tile background
    parts.push(`<rect x="${x}" y="${y}" width="${tileSize}" height="${tileSize}" rx="8" fill="${c.squares[1]}" class="square" style="animation-delay: ${delay}s"/>`);

    // Icon
    try {
      const icon = getIcon(tool);
      if (icon) {
        const svg = icon.svg;
        const viewBox = icon.viewBox || '0 0 24 24';
        const scale = tileSize * 0.6 / 24;
        const iconX = x + (tileSize - 24 * scale) / 2;
        const iconY = y + (tileSize - 24 * scale) / 2;
        parts.push(`<g transform="translate(${iconX}, ${iconY}) scale(${scale})" fill="${c.text}" class="square" style="animation-delay: ${delay + 0.1}s">${svg}</g>`);
      } else {
        // Fallback line icon
        parts.push(`<rect x="${x + tileSize * 0.2}" y="${y + tileSize * 0.4}" width="${tileSize * 0.6}" height="3" rx="1.5" fill="${c.text}" class="square" style="animation-delay: ${delay + 0.1}s"/>`);
        parts.push(`<rect x="${x + tileSize * 0.2}" y="${y + tileSize * 0.6}" width="${tileSize * 0.4}" height="3" rx="1.5" fill="${c.text}" class="square" style="animation-delay: ${delay + 0.15}s"/>`);
      }
    } catch {
      parts.push(`<rect x="${x + tileSize * 0.2}" y="${y + tileSize * 0.4}" width="${tileSize * 0.6}" height="3" rx="1.5" fill="${c.text}" class="square" style="animation-delay: ${delay + 0.1}s"/>`);
    }

    // Name - fit within tile width
    const labelY = y + tileSize + 5;
    const fitted = fitText(tool, tileSize, 4);
    drawPixelFontText(parts, fitted.text, x + (tileSize - fitted.width) / 2, labelY, fitted.size, theme, 'text-square', delay + 0.15);
  }

  parts.push(getSvgFooter());
  return parts.join('\n');
}

async function renderStatsCard(theme) {
  const c = COLORS[theme];
  const width = CARD_WIDTH_HALF;
  const height = CARD_HEIGHT_STATS;
  const parts = [getSvgHeader(width, height, theme)];

  const stats = [
    { label: 'Commits', value: githubData.commitComments?.totalCount || 234 },
    { label: 'PRs', value: githubData.pullRequests?.totalCount || 156 },
    { label: 'Issues', value: githubData.issues?.totalCount || 89 },
    { label: 'Stars', value: githubData.starredRepositories?.totalCount || 456 },
    { label: 'Repos', value: githubData.repositories?.nodes?.length || 4 }
  ];

  const maxVal = Math.max(...stats.map(s => s.value));
  const logMax = Math.log10(maxVal + 1);
  const barWidth = 50;
  const barGap = 20;
  const slotWidth = barWidth + barGap;
  const startX = (width - (stats.length * slotWidth - barGap)) / 2;
  const baseY = height - 80;
  const maxHeight = 180;

  stats.forEach((stat, i) => {
    const x = startX + i * slotWidth;
    const logVal = Math.log10(stat.value + 1);
    const barHeight = (logVal / logMax) * maxHeight;
    const numBlocks = Math.ceil(barHeight / 12);
    const delay = i * 0.2;

    // Blocks dropping in
    for (let b = 0; b < numBlocks; b++) {
      const blockY = baseY - (b + 1) * 12;
      const blockDelay = delay + b * 0.05;
      const colorIdx = Math.min(b, c.squares.length - 1);
      parts.push(`<rect x="${x}" y="${blockY}" width="${barWidth}" height="10" rx="2" fill="${c.squares[colorIdx]}" class="square" style="animation-delay: ${blockDelay}s"/>`);
    }

    // Value on top - centered on bar
    const valueStr = stat.value.toLocaleString();
    const valueWidth = measureText(valueStr, 6);
    drawPixelFontText(parts, valueStr, x + barWidth / 2 - valueWidth / 2, baseY - barHeight - 25, 6, theme, 'text-square', delay + numBlocks * 0.05 + 0.2);

    // Label - fit within slot width
    const labelY = baseY + 20;
    const fitted = fitText(stat.label, slotWidth, 5);
    drawPixelFontText(parts, fitted.text, x + slotWidth / 2 - fitted.width / 2, labelY, fitted.size, theme, 'text-square', delay + 0.3);
  });

  if (githubData._sample) {
    drawPixelFontText(parts, 'Sample data', width / 2 - 30, height - 20, 4, theme, 'text-square', 0);
  }

  parts.push(getSvgFooter());
  return parts.join('\n');
}

async function renderLanguagesCard(theme) {
  const c = COLORS[theme];
  const width = CARD_WIDTH_HALF;
  const height = CARD_HEIGHT_LANGS;
  const parts = [getSvgHeader(width, height, theme)];

  // Aggregate languages from repos
  const langSizes = {};
  githubData.repositories?.nodes?.forEach(repo => {
    repo.languages?.edges?.forEach(edge => {
      const name = edge.node.name;
      langSizes[name] = (langSizes[name] || 0) + edge.size;
    });
  });

  const sortedLangs = Object.entries(langSizes).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const totalSize = sortedLangs.reduce((sum, [, size]) => sum + size, 0);

  const gridSize = 10;
  const squareSize = 28;
  const squareGap = 4;
  const startX = (width - gridSize * (squareSize + squareGap)) / 2;
  const startY = 40;

  let filled = 0;
  const totalSquares = gridSize * gridSize;

  sortedLangs.forEach(([name, size], langIdx) => {
    const percentage = size / totalSize;
    const numSquares = Math.round(percentage * totalSquares);
    const color = c.squares[langIdx % c.squares.length];

    for (let s = 0; s < numSquares && filled < totalSquares; s++) {
      const row = Math.floor(filled / gridSize);
      const col = filled % gridSize;
      const x = startX + col * (squareSize + squareGap);
      const y = startY + row * (squareSize + squareGap);
      const delay = filled * 0.02;
      parts.push(`<rect x="${x}" y="${y}" width="${squareSize}" height="${squareSize}" rx="4" fill="${color}" class="square" style="animation-delay: ${delay}s"/>`);
      filled++;
    }
  });

  // Fill remaining with empty
  while (filled < totalSquares) {
    const row = Math.floor(filled / gridSize);
    const col = filled % gridSize;
    const x = startX + col * (squareSize + squareGap);
    const y = startY + row * (squareSize + squareGap);
    const delay = filled * 0.02;
    parts.push(`<rect x="${x}" y="${y}" width="${squareSize}" height="${squareSize}" rx="4" fill="${c.emptySquare}" class="square" style="animation-delay: ${delay}s"/>`);
    filled++;
  }

  // Legend
  let legendY = startY + gridSize * (squareSize + squareGap) + 20;
  sortedLangs.slice(0, 4).forEach(([name, size], i) => {
    const percentage = ((size / totalSize) * 100).toFixed(1);
    const color = c.squares[i % c.squares.length];
    const legendX = startX;
    parts.push(`<rect x="${legendX}" y="${legendY}" width="12" height="12" rx="2" fill="${color}"/>`);
    const label = `${name} ${percentage}%`;
    const fitted = fitText(label, width - legendX - 40, 5);
    drawPixelFontText(parts, fitted.text, legendX + 20, legendY + 2, fitted.size, theme, 'text-square', 0);
    legendY += 20;
  });

  if (githubData._sample) {
    drawPixelFontText(parts, 'Sample data', width / 2 - 30, height - 20, 4, theme, 'text-square', 0);
  }

  parts.push(getSvgFooter());
  return parts.join('\n');
}

async function renderStreakCard(theme) {
  const c = COLORS[theme];
  const width = CARD_WIDTH_FULL;
  const height = CARD_HEIGHT_STREAK;
  const parts = [getSvgHeader(width, height, theme)];

  const weeks = githubData.contributionsCollection?.contributionCalendar?.weeks || [];
  const totalContributions = githubData.contributionsCollection?.contributionCalendar?.totalContributions || 1234;

  // Calculate streaks
  let currentStreak = 0;
  let longestStreak = 0;
  let tempStreak = 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const allDays = [];
  weeks.forEach(week => {
    week.contributionDays.forEach(day => {
      allDays.push(day);
    });
  });

  allDays.forEach(day => {
    if (day.contributionCount > 0) {
      tempStreak++;
      longestStreak = Math.max(longestStreak, tempStreak);
    } else {
      tempStreak = 0;
    }
  });

  // Current streak (from today backwards)
  for (let i = allDays.length - 1; i >= 0; i--) {
    if (allDays[i].contributionCount > 0) {
      currentStreak++;
    } else {
      break;
    }
  }

  // Draw contribution graph (full year)
  const graphX = 40;
  const graphY = 40;
  const squareSize = 10;
  const squareGap = 2;

  weeks.forEach((week, w) => {
    week.contributionDays.forEach((day, d) => {
      const x = graphX + w * (squareSize + squareGap);
      const y = graphY + d * (squareSize + squareGap);
      const count = day.contributionCount;
      const color = count > 0 ? getColorForCount(count, theme) : c.emptySquare;
      const delay = (w * 7 + d) * 0.005;
      parts.push(`<rect x="${x}" y="${y}" width="${squareSize}" height="${squareSize}" rx="1" fill="${color}" class="square" style="animation-delay: ${delay}s"/>`);
    });
  });

  // Highlight longest streak
  let streakStart = -1;
  let streakLen = 0;
  tempStreak = 0;
  allDays.forEach((day, idx) => {
    if (day.contributionCount > 0) {
      if (tempStreak === 0) streakStart = idx;
      tempStreak++;
      if (tempStreak > streakLen) {
        streakLen = tempStreak;
        streakStart = idx - tempStreak + 1;
      }
    } else {
      tempStreak = 0;
    }
  });

  if (streakStart >= 0) {
    for (let i = 0; i < streakLen; i++) {
      const idx = streakStart + i;
      const w = Math.floor(idx / 7);
      const d = idx % 7;
      if (w < weeks.length && d < 7) {
        const x = graphX + w * (squareSize + squareGap);
        const y = graphY + d * (squareSize + squareGap);
        const delay = 2 + i * 0.1;
        parts.push(`<rect x="${x - 1}" y="${y - 1}" width="${squareSize + 2}" height="${squareSize + 2}" rx="2" fill="none" stroke="${c.squares[3]}" stroke-width="2" class="square" style="animation-delay: ${delay}s"/>`);
      }
    }
  }

  // Stats on the right
  const statsX = graphX + 53 * (squareSize + squareGap) + 40;
  const statsMaxWidth = width - statsX - 20;
  let statsY = graphY;

  const totalLabel = fitText('TOTAL', statsMaxWidth, 5);
  drawPixelFontText(parts, totalLabel.text, statsX, statsY, totalLabel.size, theme, 'text-square', 3);
  statsY += totalLabel.size * PIXEL_FONT.charHeight * 1.4 + 8;

  const totalVal = fitText(totalContributions.toLocaleString(), statsMaxWidth, 8);
  drawPixelFontText(parts, totalVal.text, statsX, statsY, totalVal.size, theme, 'text-square', 3.1);
  statsY += totalVal.size * PIXEL_FONT.charHeight * 1.4 + 15;

  const streakLabel = fitText('CURRENT STREAK', statsMaxWidth, 5);
  drawPixelFontText(parts, streakLabel.text, statsX, statsY, streakLabel.size, theme, 'text-square', 3.2);
  statsY += streakLabel.size * PIXEL_FONT.charHeight * 1.4 + 8;

  const streakVal = fitText(currentStreak.toString(), statsMaxWidth, 8);
  drawPixelFontText(parts, streakVal.text, statsX, statsY, streakVal.size, theme, 'text-square', 3.3);
  statsY += streakVal.size * PIXEL_FONT.charHeight * 1.4 + 15;

  const longestLabel = fitText('LONGEST STREAK', statsMaxWidth, 5);
  drawPixelFontText(parts, longestLabel.text, statsX, statsY, longestLabel.size, theme, 'text-square', 3.4);
  statsY += longestLabel.size * PIXEL_FONT.charHeight * 1.4 + 8;

  const longestVal = fitText(longestStreak.toString(), statsMaxWidth, 8);
  drawPixelFontText(parts, longestVal.text, statsX, statsY, longestVal.size, theme, 'text-square', 3.5);

  if (githubData._sample) {
    drawPixelFontText(parts, 'Sample data', width / 2 - 30, height - 20, 4, theme, 'text-square', 0);
  }

  parts.push(getSvgFooter());
  return parts.join('\n');
}

async function renderProjectsHeaderCard(theme) {
  const c = COLORS[theme];
  const width = CARD_WIDTH_FULL;
  const height = 140;
  const parts = [getSvgHeader(width, height, theme)];

  drawPixelFontText(parts, 'PINNED REPOSITORIES', 40, 70, 10, theme, 'text-square', 0.5);

  parts.push(getSvgFooter());
  return parts.join('\n');
}

async function renderProjectCard(project, theme, index) {
  const c = COLORS[theme];
  const width = CARD_WIDTH_HALF;
  const height = CARD_HEIGHT_PROJECT;
  const parts = [getSvgHeader(width, height, theme)];

  const delay = index * 0.2;
  const padding = 20;
  const textMaxWidth = width - padding * 2;

  // Repo name - fit
  const nameFitted = fitText(project.name, textMaxWidth, 8);
  drawPixelFontText(parts, nameFitted.text, padding, 30, nameFitted.size, theme, 'text-square', delay);

  // Description - wrapped
  let currentY = 30 + nameFitted.size * PIXEL_FONT.charHeight * 1.4 + 10;
  currentY = drawWrappedText(parts, project.description || 'No description', padding, currentY, textMaxWidth, 5, theme, 'text-square', delay + 0.1);

  // Language dot
  const langColor = project.languageColor || '#8b949e';
  parts.push(`<circle cx="${padding}" cy="${currentY + 15}" r="6" fill="${langColor}" class="square" style="animation-delay: ${delay + 0.2}s"/>`);
  const langFitted = fitText(project.language || 'Unknown', textMaxWidth - 25, 5);
  drawPixelFontText(parts, langFitted.text, padding + 15, currentY + 15, langFitted.size, theme, 'text-square', delay + 0.2);

  currentY += 30;

  // Tags - fit within card width
  let tagX = padding;
  (project.tags || []).forEach((tag, i) => {
    const tagFitted = fitText(tag, textMaxWidth - tagX - padding, 4);
    const tagWidth = tagFitted.width + 12;
    if (tagX + tagWidth > width - padding) return; // skip if no space
    parts.push(`<rect x="${tagX}" y="${currentY}" width="${tagWidth}" height="20" rx="4" fill="${c.squares[1]}" class="square" style="animation-delay: ${delay + 0.3 + i * 0.05}s"/>`);
    drawPixelFontText(parts, tagFitted.text, tagX + 6, currentY + 2, tagFitted.size, theme, 'text-square', delay + 0.35 + i * 0.05);
    tagX += tagWidth + 8;
  });

  if (githubData._sample) {
    drawPixelFontText(parts, 'Sample data', width / 2 - 30, height - 20, 4, theme, 'text-square', 0);
  }

  parts.push(getSvgFooter());
  return parts.join('\n');
}

async function renderLinksCard(theme) {
  const c = COLORS[theme];
  const width = CARD_WIDTH_FULL;
  const height = CARD_HEIGHT_LINKS;
  const parts = [getSvgHeader(width, height, theme)];

  const links = [
    { key: 'github', label: 'GitHub', icon: 'github' },
    { key: 'linkedin', label: 'LinkedIn', icon: 'linkedin' },
    { key: 'instagram', label: 'Instagram', icon: 'instagram' },
    { key: 'email', label: 'Email', icon: 'mail' }
  ];

  const buttonWidth = 230;
  const buttonHeight = 50;
  const gap = 20;
  const startX = (width - (links.length * (buttonWidth + gap) - gap)) / 2;
  const y = (height - buttonHeight) / 2;

  links.forEach((link, i) => {
    const x = startX + i * (buttonWidth + gap);
    const delay = i * 0.15;
    const url = config.links[link.key];

    parts.push(`<a href="${url}" target="_blank" rel="noopener noreferrer">`);
    parts.push(`<rect x="${x}" y="${y}" width="${buttonWidth}" height="${buttonHeight}" rx="8" fill="${c.squares[1]}" class="square" style="animation-delay: ${delay}s"/>`);

    // Simple icon fallback
    const iconX = x + 20;
    const iconY = y + 10;
    if (link.icon === 'github') {
      parts.push(`<path d="M${iconX} ${iconY+20} C${iconX} ${iconY+10} ${iconX+10} ${iconY} ${iconX+15} ${iconY} C${iconX+20} ${iconY} ${iconX+30} ${iconY+10} ${iconX+30} ${iconY+20} C${iconX+30} ${iconY+25} ${iconX+28} ${iconY+28} ${iconX+25} ${iconY+30} C${iconX+25} ${iconY+32} ${iconX+23} ${iconY+34} ${iconX+20} ${iconY+36} C${iconX+17} ${iconY+34} ${iconX+15} ${iconY+32} ${iconX+15} ${iconY+30} C${iconX+12} ${iconY+28} ${iconX+10} ${iconY+25} ${iconX+10} ${iconY+20} C${iconX+10} ${iconY+10} ${iconX+20} ${iconY} ${iconX+25} ${iconY} C${iconX+30} ${iconY} ${iconX+40} ${iconY+10} ${iconX+40} ${iconY+20}" fill="${c.text}" transform="scale(0.4) translate(${iconX*2.5} ${iconY*2.5})" class="square" style="animation-delay: ${delay + 0.1}s"/>`);
    } else if (link.icon === 'mail') {
      parts.push(`<rect x="${iconX}" y="${iconY}" width="24" height="16" rx="2" fill="none" stroke="${c.text}" stroke-width="2" class="square" style="animation-delay: ${delay + 0.1}s"/>`);
      parts.push(`<line x1="${iconX+4}" y1="${iconY+4}" x2="${iconX+20}" y2="${iconY+12}" stroke="${c.text}" stroke-width="2" class="square" style="animation-delay: ${delay + 0.1}s"/>`);
      parts.push(`<line x1="${iconX+20}" y1="${iconY+4}" x2="${iconX+4}" y2="${iconY+12}" stroke="${c.text}" stroke-width="2" class="square" style="animation-delay: ${delay + 0.1}s"/>`);
    } else {
      parts.push(`<circle cx="${iconX+12}" cy="${iconY+12}" r="10" fill="${c.text}" class="square" style="animation-delay: ${delay + 0.1}s"/>`);
    }

    drawPixelFontText(parts, link.label, x + 50, y + 15, 6, theme, 'text-square', delay + 0.2);
    parts.push('</a>');
  });

  parts.push(getSvgFooter());
  return parts.join('\n');
}

async function renderFooterCard(theme) {
  const c = COLORS[theme];
  const width = CARD_WIDTH_FULL;
  const height = CARD_HEIGHT_FOOTER;
  const parts = [getSvgHeader(width, height, theme)];

  drawPixelFontText(parts, 'git push origin main', 40, 30, 8, theme, 'text-square', 0.5);

  // Progress bar
  const barX = 40;
  const barY = 60;
  const barWidth = width - 80;
  const barHeight = 20;
  const segments = 40;
  const segmentWidth = barWidth / segments;

  for (let i = 0; i < segments; i++) {
    const delay = 0.5 + i * 0.05;
    const colorIdx = Math.floor(i / segments * (c.squares.length - 1));
    parts.push(`<rect x="${barX + i * segmentWidth}" y="${barY}" width="${segmentWidth - 2}" height="${barHeight}" rx="2" fill="${c.squares[colorIdx]}" class="square" style="animation-delay: ${delay}s"/>`);
  }

  const msgFitted = fitText('Everything up-to-date', width - 80, 6);
  drawPixelFontText(parts, msgFitted.text, 40, barY + barHeight + 25, msgFitted.size, theme, 'text-square', 3);

  parts.push(getSvgFooter());
  return parts.join('\n');
}

function generateReadme() {
  const cards = [
    { name: 'header', width: '100%', height: CARD_HEIGHT_HEADER },
    { name: 'about', width: '100%', height: CARD_HEIGHT_ABOUT },
    { name: 'stack', width: '100%', height: CARD_HEIGHT_STACK },
    { name: 'stats', width: '49%', height: CARD_HEIGHT_STATS },
    { name: 'languages', width: '49%', height: CARD_HEIGHT_LANGS },
    { name: 'streak', width: '100%', height: CARD_HEIGHT_STREAK },
    { name: 'projects-header', width: '100%', height: 140 },
    { name: 'project-0', width: '49%', height: CARD_HEIGHT_PROJECT },
    { name: 'project-1', width: '49%', height: CARD_HEIGHT_PROJECT },
    { name: 'project-2', width: '49%', height: CARD_HEIGHT_PROJECT },
    { name: 'project-3', width: '49%', height: CARD_HEIGHT_PROJECT },
    { name: 'links', width: '100%', height: CARD_HEIGHT_LINKS },
    { name: 'footer', width: '100%', height: CARD_HEIGHT_FOOTER }
  ];

  let readme = '# ' + config.shortName + '\n\n';
  let inHalfRow = false;
  let halfCount = 0;

  cards.forEach((card) => {
    const lightPath = `profile/cards/${card.name}-light.svg`;
    const darkPath = `profile/cards/${card.name}-dark.svg`;
    const alt = card.name.replace(/-/g, ' ');

    if (card.width === '100%') {
      if (inHalfRow) {
        readme += '</div>\n\n';
        inHalfRow = false;
        halfCount = 0;
      }
      readme += `<picture>\n`;
      readme += `  <source media="(prefers-color-scheme: dark)" srcset="${darkPath}">\n`;
      readme += `  <img src="${lightPath}" alt="${alt}" width="${card.width}" height="${card.height}">\n`;
      readme += `</picture>\n\n`;
    } else {
      if (!inHalfRow) {
        readme += '<div style="display: flex; justify-content: space-between;">\n';
        inHalfRow = true;
        halfCount = 0;
      }
      readme += `<picture>\n`;
      readme += `  <source media="(prefers-color-scheme: dark)" srcset="${darkPath}">\n`;
      readme += `  <img src="${lightPath}" alt="${alt}" width="${card.width}" height="${card.height}">\n`;
      readme += `</picture>\n`;
      halfCount++;
      if (halfCount === 2) {
        readme += '</div>\n\n';
        inHalfRow = false;
        halfCount = 0;
      }
    }
  });

  if (inHalfRow) {
    readme += '</div>\n\n';
  }

  readme += '---\n\n';
  readme += '*Generated with [github-profile-cards](https://github.com/sankil-sudrik/github-profile-cards)*\n';

  return readme;
}

async function main() {
  config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));

  if (fs.existsSync(DATA_PATH)) {
    githubData = JSON.parse(fs.readFileSync(DATA_PATH, 'utf-8'));
  } else {
    githubData = { _sample: true };
  }

  if (!fs.existsSync(CARDS_DIR)) {
    fs.mkdirSync(CARDS_DIR, { recursive: true });
  }

  console.log('Rendering cards...');

  // Render all cards for both themes
  const headerLight = await renderHeaderCard('light');
  const headerDark = await renderHeaderCard('dark');
  fs.writeFileSync(path.join(CARDS_DIR, 'header-light.svg'), headerLight);
  fs.writeFileSync(path.join(CARDS_DIR, 'header-dark.svg'), headerDark);

  const aboutLight = await renderAboutCard('light');
  const aboutDark = await renderAboutCard('dark');
  fs.writeFileSync(path.join(CARDS_DIR, 'about-light.svg'), aboutLight);
  fs.writeFileSync(path.join(CARDS_DIR, 'about-dark.svg'), aboutDark);

  const stackLight = await renderStackCard('light');
  const stackDark = await renderStackCard('dark');
  fs.writeFileSync(path.join(CARDS_DIR, 'stack-light.svg'), stackLight);
  fs.writeFileSync(path.join(CARDS_DIR, 'stack-dark.svg'), stackDark);

  const statsLight = await renderStatsCard('light');
  const statsDark = await renderStatsCard('dark');
  fs.writeFileSync(path.join(CARDS_DIR, 'stats-light.svg'), statsLight);
  fs.writeFileSync(path.join(CARDS_DIR, 'stats-dark.svg'), statsDark);

  const langsLight = await renderLanguagesCard('light');
  const langsDark = await renderLanguagesCard('dark');
  fs.writeFileSync(path.join(CARDS_DIR, 'languages-light.svg'), langsLight);
  fs.writeFileSync(path.join(CARDS_DIR, 'languages-dark.svg'), langsDark);

  const streakLight = await renderStreakCard('light');
  const streakDark = await renderStreakCard('dark');
  fs.writeFileSync(path.join(CARDS_DIR, 'streak-light.svg'), streakLight);
  fs.writeFileSync(path.join(CARDS_DIR, 'streak-dark.svg'), streakDark);

  const projectsHeaderLight = await renderProjectsHeaderCard('light');
  const projectsHeaderDark = await renderProjectsHeaderCard('dark');
  fs.writeFileSync(path.join(CARDS_DIR, 'projects-header-light.svg'), projectsHeaderLight);
  fs.writeFileSync(path.join(CARDS_DIR, 'projects-header-dark.svg'), projectsHeaderDark);

  for (let i = 0; i < config.projects.length; i++) {
    const projLight = await renderProjectCard(config.projects[i], 'light', i);
    const projDark = await renderProjectCard(config.projects[i], 'dark', i);
    fs.writeFileSync(path.join(CARDS_DIR, `project-${i}-light.svg`), projLight);
    fs.writeFileSync(path.join(CARDS_DIR, `project-${i}-dark.svg`), projDark);
  }

  const linksLight = await renderLinksCard('light');
  const linksDark = await renderLinksCard('dark');
  fs.writeFileSync(path.join(CARDS_DIR, 'links-light.svg'), linksLight);
  fs.writeFileSync(path.join(CARDS_DIR, 'links-dark.svg'), linksDark);

  const footerLight = await renderFooterCard('light');
  const footerDark = await renderFooterCard('dark');
  fs.writeFileSync(path.join(CARDS_DIR, 'footer-light.svg'), footerLight);
  fs.writeFileSync(path.join(CARDS_DIR, 'footer-dark.svg'), footerDark);

  // Generate README
  const readme = generateReadme();
  fs.writeFileSync(README_PATH, readme);

  console.log('All cards rendered and README.md generated!');
}

main().catch(err => {
  console.error('Render failed:', err);
  process.exit(1);
});