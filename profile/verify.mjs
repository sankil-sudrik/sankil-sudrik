import fs from 'fs';
import path from 'path';

const CARDS_DIR = path.resolve('profile/cards');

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

const PIXEL_FONT = {
  charWidth: 5,
  charHeight: 7,
  spacing: 1
};

function estimateTextWidth(text, size) {
  const chars = text.length;
  return chars * size * PIXEL_FONT.charWidth + Math.max(0, chars - 1) * size * PIXEL_FONT.spacing;
}

function estimateTextHeight(size, lines = 1) {
  return lines * size * PIXEL_FONT.charHeight + Math.max(0, lines - 1) * size * PIXEL_FONT.spacing;
}

function parseTextBlocks(svgContent) {
  const blocks = [];
  const lines = svgContent.split('\n');

  let currentBlock = null;

  for (const line of lines) {
    const match = line.match(/<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" fill="[^"]+" class="text-square"/);
    if (match) {
      const x = parseFloat(match[1]);
      const y = parseFloat(match[2]);
      const size = parseFloat(match[3]); // square size = font size

      if (!currentBlock) {
        currentBlock = { x, y, size, squares: [], minX: x, maxX: x + size, minY: y, maxY: y + size };
      }

      currentBlock.squares.push({ x, y, size });
      currentBlock.minX = Math.min(currentBlock.minX, x);
      currentBlock.maxX = Math.max(currentBlock.maxX, x + size);
      currentBlock.minY = Math.min(currentBlock.minY, y);
      currentBlock.maxY = Math.max(currentBlock.maxY, y + size);
    } else if (currentBlock) {
      // End of text block (hit a non-text-square element)
      currentBlock.width = currentBlock.maxX - currentBlock.minX;
      currentBlock.height = currentBlock.maxY - currentBlock.minY;
      blocks.push(currentBlock);
      currentBlock = null;
    }
  }

  if (currentBlock) {
    currentBlock.width = currentBlock.maxX - currentBlock.minX;
    currentBlock.height = currentBlock.maxY - currentBlock.minY;
    blocks.push(currentBlock);
  }

  // Merge adjacent blocks on the same line (same y, small x gap)
  const merged = [];
  for (const block of blocks) {
    let mergedBlock = block;
    for (const existing of merged) {
      const sameLine = Math.abs(existing.minY - block.minY) < block.size * 2;
      const closeX = block.minX - existing.maxX < block.size * 3;
      if (sameLine && closeX) {
        existing.maxX = Math.max(existing.maxX, block.maxX);
        existing.maxY = Math.max(existing.maxY, block.maxY);
        existing.width = existing.maxX - existing.minX;
        existing.height = existing.maxY - existing.minY;
        mergedBlock = null;
        break;
      }
    }
    if (mergedBlock) {
      merged.push(mergedBlock);
    }
  }

  return merged;
}

function checkCard(cardName, svgContent, width, height) {
  const issues = [];

  const viewBoxMatch = svgContent.match(/viewBox="0 0 (\d+) (\d+)"/);
  const vbWidth = viewBoxMatch ? parseInt(viewBoxMatch[1]) : width;
  const vbHeight = viewBoxMatch ? parseInt(viewBoxMatch[2]) : height;

  const textBlocks = parseTextBlocks(svgContent);

  for (const block of textBlocks) {
    if (block.minX < 0) {
      issues.push({ card: cardName, type: 'overflow-left', block, detail: `minX=${block.minX} < 0` });
    }
    if (block.maxX > vbWidth) {
      issues.push({ card: cardName, type: 'overflow-right', block, detail: `maxX=${block.maxX} > ${vbWidth}` });
    }
    if (block.minY < 0) {
      issues.push({ card: cardName, type: 'overflow-top', block, detail: `minY=${block.minY} < 0` });
    }
    if (block.maxY > vbHeight) {
      issues.push({ card: cardName, type: 'overflow-bottom', block, detail: `maxY=${block.maxY} > ${vbHeight}` });
    }
  }

  // Check block-to-block overlaps (only different text blocks)
  for (let i = 0; i < textBlocks.length; i++) {
    for (let j = i + 1; j < textBlocks.length; j++) {
      const a = textBlocks[i];
      const b = textBlocks[j];

      // Skip if they're on very different y positions (different lines)
      const lineHeight = a.size * PIXEL_FONT.charHeight * 1.4;
      if (Math.abs(a.minY - b.minY) > lineHeight * 1.5) continue;

      const overlapX = !(a.maxX <= b.minX || b.maxX <= a.minX);
      const overlapY = !(a.maxY <= b.minY || b.maxY <= a.minY);
      if (overlapX && overlapY) {
        issues.push({
          card: cardName,
          type: 'text-overlap',
          blocks: [a, b],
          detail: `Text blocks at y≈${a.minY} and y≈${b.minY} overlap horizontally`
        });
      }
    }
  }

  return { cardName, width: vbWidth, height: vbHeight, blockCount: textBlocks.length, issues };
}

function main() {
  const cards = [
    { name: 'header-light', width: CARD_WIDTH_FULL, height: CARD_HEIGHT_HEADER },
    { name: 'header-dark', width: CARD_WIDTH_FULL, height: CARD_HEIGHT_HEADER },
    { name: 'about-light', width: CARD_WIDTH_FULL, height: CARD_HEIGHT_ABOUT },
    { name: 'about-dark', width: CARD_WIDTH_FULL, height: CARD_HEIGHT_ABOUT },
    { name: 'stack-light', width: CARD_WIDTH_FULL, height: CARD_HEIGHT_STACK },
    { name: 'stack-dark', width: CARD_WIDTH_FULL, height: CARD_HEIGHT_STACK },
    { name: 'stats-light', width: CARD_WIDTH_HALF, height: CARD_HEIGHT_STATS },
    { name: 'stats-dark', width: CARD_WIDTH_HALF, height: CARD_HEIGHT_STATS },
    { name: 'languages-light', width: CARD_WIDTH_HALF, height: CARD_HEIGHT_LANGS },
    { name: 'languages-dark', width: CARD_WIDTH_HALF, height: CARD_HEIGHT_LANGS },
    { name: 'streak-light', width: CARD_WIDTH_FULL, height: CARD_HEIGHT_STREAK },
    { name: 'streak-dark', width: CARD_WIDTH_FULL, height: CARD_HEIGHT_STREAK },
    { name: 'projects-header-light', width: CARD_WIDTH_FULL, height: 140 },
    { name: 'projects-header-dark', width: CARD_WIDTH_FULL, height: 140 },
    { name: 'project-0-light', width: CARD_WIDTH_HALF, height: CARD_HEIGHT_PROJECT },
    { name: 'project-0-dark', width: CARD_WIDTH_HALF, height: CARD_HEIGHT_PROJECT },
    { name: 'project-1-light', width: CARD_WIDTH_HALF, height: CARD_HEIGHT_PROJECT },
    { name: 'project-1-dark', width: CARD_WIDTH_HALF, height: CARD_HEIGHT_PROJECT },
    { name: 'project-2-light', width: CARD_WIDTH_HALF, height: CARD_HEIGHT_PROJECT },
    { name: 'project-2-dark', width: CARD_WIDTH_HALF, height: CARD_HEIGHT_PROJECT },
    { name: 'project-3-light', width: CARD_WIDTH_HALF, height: CARD_HEIGHT_PROJECT },
    { name: 'project-3-dark', width: CARD_WIDTH_HALF, height: CARD_HEIGHT_PROJECT },
    { name: 'links-light', width: CARD_WIDTH_FULL, height: CARD_HEIGHT_LINKS },
    { name: 'links-dark', width: CARD_WIDTH_FULL, height: CARD_HEIGHT_LINKS },
    { name: 'footer-light', width: CARD_WIDTH_FULL, height: CARD_HEIGHT_FOOTER },
    { name: 'footer-dark', width: CARD_WIDTH_FULL, height: CARD_HEIGHT_FOOTER },
  ];

  let totalIssues = 0;

  for (const card of cards) {
    const filePath = path.join(CARDS_DIR, `${card.name}.svg`);
    if (!fs.existsSync(filePath)) {
      console.log(`MISSING: ${card.name}`);
      continue;
    }
    const content = fs.readFileSync(filePath, 'utf-8');
    const result = checkCard(card.name, content, card.width, card.height);

    if (result.issues.length > 0) {
      console.log(`\n${card.name}: ${result.issues.length} issues`);
      for (const issue of result.issues) {
        console.log(`  [${issue.type}] ${issue.detail}`);
        totalIssues++;
      }
    } else {
      console.log(`${card.name}: OK (${result.blockCount} text blocks)`);
    }
  }

  console.log(`\n=== Total issues: ${totalIssues} ===`);
  process.exit(totalIssues > 0 ? 1 : 0);
}

main();