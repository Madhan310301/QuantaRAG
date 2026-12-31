import { isNil, parseNumber } from './numbers';
import { pageTitle, union } from './tables';
import type { Cell, Page, Passage } from './types';

const BULLET = /^(?:[•▪●◦‣■□➢✓–-]|\(?\d{1,2}[.)](?!\d)|\([a-z]\))\s*/;
const MAX = 420;

interface Block {
  x0: number;
  bullet: boolean;
  section: string;
  cells: Cell[];
}

/** The title a list item stands under: the last short, plain block in the same column. */
function sectionFor(blocks: Block[], cell: Cell): string {
  const column = [...blocks].reverse().find((b) => Math.abs(b.x0 - cell.x0) < 45 && b.cells[0].y1 <= cell.y1);
  if (!column) return '';
  if (column.bullet) return column.section;
  const text = column.cells.map((c) => c.text).join(' ');
  return text.split(' ').length <= 7 && /[a-z]{3}/i.test(text) && !/[.,;]$/.test(text) ? text : '';
}

/** Puts lines that belong together back into paragraphs, column by column. */
function toBlocks(page: Page): Block[] {
  const blocks: Block[] = [];
  for (const line of page.lines) {
    let bullet = false;
    // The words of a table row are not a sentence.
    if (line.cells.filter((c) => !/^\d$/.test(c.text) && (parseNumber(c.text) || isNil(c.text))).length >= 2) continue;
    for (const cell of line.cells) {
      if (BULLET.test(cell.text) && cell.text.replace(BULLET, '') === '') {
        bullet = true;
        continue;
      }
      const size = cell.y1 - cell.y0;
      const starts = bullet || BULLET.test(cell.text);
      bullet = false;
      const home = starts
        ? undefined
        : [...blocks].reverse().find((b) => {
            const last = b.cells[b.cells.length - 1];
            const gap = cell.y1 - last.y1;
            const lastSize = last.y1 - last.y0;
            return gap > 0 && gap < Math.max(size, lastSize) * 1.95 && Math.abs(size - lastSize) < lastSize * 0.3 && Math.abs(cell.x0 - b.x0) < size * 2.2;
          });
      if (home) home.cells.push(cell);
      else blocks.push({ x0: cell.x0, bullet: starts, section: starts ? sectionFor(blocks, cell) : '', cells: [cell] });
    }
  }
  return blocks;
}

/** Cuts a page into short quotes of one to three sentences, each with its place on the page. */
export function readPassages(page: Page, docId: string): Passage[] {
  const out: Passage[] = [];
  const heading = pageTitle(page);
  for (const block of toBlocks(page)) {
    const spans: { from: number; to: number; cell: Cell }[] = [];
    let text = '';
    for (const cell of block.cells) {
      if (text) text += ' ';
      const from = text.length;
      text += cell.text;
      spans.push({ from, to: text.length, cell });
    }
    if (text.split(' ').length < 5 || (text.match(/[a-z]/gi)?.length ?? 0) < text.length * 0.45) continue;

    const ends = [...text.matchAll(/[.!?]["”’)]*\s+(?=["“‘(]?[A-Z₹$])/g)]
      .map((m) => m.index + m[0].length)
      .filter((at) => !/\b(?:Mr|Mrs|Ms|Dr|No|Inc|Ltd|Co|Rs|vs|U\.S|Sr|Jr|St|approx)\.\s*$/.test(text.slice(0, at)));
    const cuts = [0, ...ends, text.length];
    let start = 0;
    for (let i = 1; i < cuts.length; i++) {
      const isLast = i === cuts.length - 1;
      if (!isLast && cuts[i + 1] - start <= MAX) continue;
      const quote = text.slice(start, cuts[i]).trim();
      const lines = spans.filter((s) => s.to > start && s.from < cuts[i]).map((s) => s.cell);
      if (quote.split(' ').length >= 4 && lines.length)
        out.push({ id: `${docId}:p${page.number}:${out.length}`, docId, page: page.number, heading, section: block.section, text: quote.replace(BULLET, ''), box: union(lines) });
      start = cuts[i];
    }
  }
  return out;
}
