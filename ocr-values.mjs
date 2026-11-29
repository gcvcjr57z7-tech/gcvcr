import { experienceForRank, MAX_INPUT_RANK, LAST_RANK_STEP } from './calc.mjs';

const maximum = experienceForRank(MAX_INPUT_RANK) + LAST_RANK_STEP;
// OCR can misread the first glyph on decorated cards.
const labelPattern = /(?:累\s*)?計\s*獲\s*得\s*経\s*験\s*値/g;
const numberPattern = /\d{1,3}(?:,\s*\d{3})+|\d{1,3}(?:[ \t]+\d{3})+|\d+/g;
const numericFragment = /^[\d,.\s]+$/;
const normalize = text => String(text ?? '').normalize('NFKC');
const byLeft = (a, b) => a.bbox.x0 - b.bbox.x0;

function parseExperience(match) {
  const value = Number(match.replace(/\D/g, ''));
  return Number.isSafeInteger(value) && value < maximum ? value : null;
}

export function croppedExperience(text) {
  const value = normalize(text).trim().replace(/[ \t]/g, '');
  if (!/^\d+(?:[,.]\d{3})*$/.test(value)) return null;
  return parseExperience(value);
}

function sameRow(a, b) {
  const overlap = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return overlap >= Math.min(a.y1 - a.y0, b.y1 - b.y0) * 0.5;
}

function rightHandExperience(suffix, anchor, right) {
  let number = suffix.replace(/^[\s:]+/, '');
  if (number && !numericFragment.test(number)) return null;
  let previous = number ? anchor : null;
  let digitWidth = (anchor.bbox.y1 - anchor.bbox.y0) / 2;

  for (const word of right) {
    const fragment = previous ? word.text : word.text.replace(/^[\s:]+/, '');
    if (!fragment) continue;
    if (!numericFragment.test(fragment)) break;
    if (previous && word.bbox.x0 - previous.bbox.x1 > digitWidth * 2) break;

    number += fragment;
    previous = word;
    const characters = fragment.replace(/\s/g, '').length;
    const width = (word.bbox.x1 - word.bbox.x0) / characters;
    if (/\d/.test(fragment) && width > 0) digitWidth = width;
  }

  // The card's small yellow thousands separators can be read as periods.
  const compact = number.replace(/\s/g, '').replace(/\./g, ',');
  if (!/^\d(?:[\d,]*\d)?$/.test(compact)) return null;
  return parseExperience(compact);
}

function valuesToRight(blocks) {
  const lines = blocks.flatMap(block => block.paragraphs.flatMap(paragraph => paragraph.lines));
  const wordLines = lines.map(line => line.words
    .filter(word => word.bbox && normalize(word.text).trim())
    .map(word => ({ text: normalize(word.text).trim(), bbox: word.bbox }))
    .sort(byLeft));
  const words = wordLines.flat();
  const values = new Set();

  for (const line of wordLines) {
    let offset = 0;
    const endpoints = line.map(word => {
      offset += word.text.length + 1;
      return offset - 1;
    });
    const text = line.map(word => word.text).join(' ');
    for (const label of text.matchAll(labelPattern)) {
      const labelEnd = label.index + label[0].length;
      const index = endpoints.findIndex(end => end >= labelEnd);
      const anchor = line[index];
      const suffix = text.slice(labelEnd, endpoints[index]);
      // Sparse OCR can put the label and the number in separate layout blocks.
      const right = words.filter(word => word !== anchor
        && word.bbox.x0 >= anchor.bbox.x1
        && sameRow(word.bbox, anchor.bbox)).sort(byLeft);
      const value = rightHandExperience(suffix, anchor, right);
      if (value !== null) values.add(value);
    }
  }
  return [...values];
}

export function experienceCandidates(text, blocks = []) {
  const preferred = valuesToRight(blocks ?? []);
  if (preferred.length) return preferred.map(value => ({ value, priority: 1 }));

  // Without a verified label and row, offer numbers for manual selection only.
  const values = new Set();
  for (const match of normalize(text).matchAll(numberPattern)) {
    if (match[0].replace(/\D/g, '').length < 5) continue;
    const value = parseExperience(match[0]);
    if (value !== null) values.add(value);
  }
  return [...values].sort((a, b) => b - a).slice(0, 12).map(value => ({ value, priority: 0 }));
}

// Sparse OCR can put fragments of the label and its value in independent blocks.
export function experienceRowRectangle(blocks, width, height) {
  const words = (blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words)))
    .filter(w => w.bbox && w.text.trim()).sort(byLeft);
  for (const first of words) {
    if (!/[累計獲]/.test(first.text)) continue;
    let label = '', end = first.bbox;
    const h = end.y1 - end.y0;
    for (const word of words.filter(w => w.bbox.x0 >= first.bbox.x0 && sameRow(w.bbox, first.bbox))) {
      if (word.bbox.x0 - end.x1 > h || label.length > 12) break;
      const part = normalize(word.text).replace(/\s/g, '');
      if (/\d/.test(part)) break;
      label += part;
      end = word.bbox;
      // Allow one misread character, but require the identifying prefix and suffix.
      if (!/(?:累計.{0,3}経験値|計獲得経.値|獲得経験値)[:：]?$/.test(label)) continue;
      const left = Math.max(0, Math.floor(end.x1));
      const top = Math.max(0, Math.floor(first.bbox.y0 - h * .22));
      const bottom = Math.min(height, Math.ceil(first.bbox.y1 + h * .22));
      const rightWords = words.filter(w => w.bbox.x0 >= left && sameRow(w.bbox, first.bbox));
      const start = rightWords.find(w => /\d/.test(normalize(w.text)));
      let right = start ? start.bbox.x1 : left + h * 12;
      if (start) {
        for (const next of rightWords.filter(w => w.bbox.x0 > start.bbox.x0)) {
          if (next.bbox.x0 - right > h || !/[\d,.]/.test(normalize(next.text))) break;
          right = Math.max(right, next.bbox.x1);
        }
        // Include trailing glyphs even when the layout pass missed some digits.
        right = Math.max(right + h * .4, start.bbox.x0 + h * 6);
      }
      const x = start ? Math.max(left, Math.floor(start.bbox.x0 - h * .35)) : left;
      const cropWidth = Math.min(width, Math.ceil(right)) - x;
      if (cropWidth > 2 && bottom > top) return {left:x, top, width:cropWidth, height:bottom-top};
    }
  }
  return null;
}
