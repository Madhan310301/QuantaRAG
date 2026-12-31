import type { Cell, Line, RawItem } from './types';

const height = (b: { y0: number; y1: number }) => b.y1 - b.y0;

const tidy = (text: string) =>
  text
    .replace(/[\u00a0\u2000-\u200a\u202f]/g, ' ')
    .replace(/[\u200b\u00ad\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Joins pieces of text into cells. A gap wider than a normal space starts a new cell. */
function toCells(items: RawItem[]): Cell[] {
  const sorted = [...items].sort((a, b) => a.x0 - b.x0);
  const cells: Cell[] = [];
  for (const item of sorted) {
    const last = cells[cells.length - 1];
    const size = height(item);
    const gap = last ? item.x0 - last.x1 : Infinity;
    // Some PDFs draw the same words twice for a bold effect.
    if (last && gap < -size && last.text.endsWith(tidy(item.text))) continue;
    if (last && gap < size * 0.95) {
      last.text += (gap > size * 0.12 && !/\s$/.test(last.text) ? ' ' : '') + item.text;
      last.x1 = Math.max(last.x1, item.x1);
      last.y0 = Math.min(last.y0, item.y0);
      last.y1 = Math.max(last.y1, item.y1);
    } else {
      cells.push({ ...item });
    }
  }
  return cells.map((c) => ({ ...c, text: tidy(c.text) })).filter((c) => c.text);
}

/** Groups loose pieces of text into lines, top to bottom. */
export function toLines(items: RawItem[]): Line[] {
  const sorted = items
    .filter((i) => i.text.trim() && height(i) > 0)
    .sort((a, b) => a.y1 - b.y1 || a.x0 - b.x0);

  const rows: { base: number; size: number; items: RawItem[] }[] = [];
  for (const item of sorted) {
    const size = height(item);
    // Look back a few rows, because small raised text can sit between two baselines.
    const row = rows
      .slice(-4)
      .reverse()
      .find((r) => Math.abs(r.base - item.y1) <= Math.min(r.size, size) * 0.45);
    if (row) {
      row.items.push(item);
      row.base = (row.base * (row.items.length - 1) + item.y1) / row.items.length;
      row.size = Math.max(row.size, size);
    } else {
      rows.push({ base: item.y1, size, items: [item] });
    }
  }

  return rows
    .map((row) => {
      const cells = toCells(row.items);
      return {
        cells,
        text: cells.map((c) => c.text).join('  '),
        x0: Math.min(...cells.map((c) => c.x0)),
        x1: Math.max(...cells.map((c) => c.x1)),
        y0: Math.min(...cells.map((c) => c.y0)),
        y1: Math.max(...cells.map((c) => c.y1)),
      };
    })
    .filter((line) => line.cells.length > 0)
    .sort((a, b) => a.y1 - b.y1);
}
