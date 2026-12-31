import { currencyIn, isCurrencyMark, isNil, parseNumber, scaleIn } from './numbers';
import { dayAndMonth, findMentions, joinYear, quarterAlone, spanIn, type Mention } from './periods';
import type { Box, Cell, Fact, Line, Measure, Page, Span, Unit } from './types';

interface Column {
  x0: number;
  x1: number;
  text: string;
  mention: Mention | null;
  measure: Measure;
  span: Span | null;
  currency: string;
  scale: string;
  tag: string;
}

/** A number found in a table, before we know when the company's financial year ends. */
export interface DraftFact extends Omit<Fact, 'id' | 'docId' | 'period'> {
  mention: Mention | null;
  span: Span | null;
}

const mid = (b: { x0: number; x1: number }) => (b.x0 + b.x1) / 2;
const sizeOf = (l: Line) => Math.max(...l.cells.map((c) => c.y1 - c.y0));

export function union(boxes: Box[]): Box {
  return {
    x0: Math.min(...boxes.map((b) => b.x0)),
    y0: Math.min(...boxes.map((b) => b.y0)),
    x1: Math.max(...boxes.map((b) => b.x1)),
    y1: Math.max(...boxes.map((b) => b.y1)),
  };
}

function measureIn(text: string): Measure | null {
  if (/%\s*of|\bmix\b|as\s+a\s+%|percent(age)?\s+of/i.test(text)) return 'share';
  if (/\bqoq\b|sequential|quarter[\s-]*(on|over)/i.test(text)) return 'qoq';
  if (/\byoy\b|^\s*vs\.?\s|year[\s-]*(on|over)/i.test(text)) return 'yoy';
  if (/growth|change|variance|increase|decrease|\bvar\b|guidance|outlook|constant|adjust|impact/i.test(text)) return 'other';
  return null;
}

/** Is this cell the title of a column of figures for one period? */
function headerMention(text: string): Mention | null {
  const found = findMentions(text);
  if (found.length !== 1) return null;
  const rest = text.slice(0, found[0].index) + text.slice(found[0].index + found[0].length);
  const extra = rest
    .replace(/\b(as\s+(at|on|of)|quarter|quarterly|year|months?|weeks?|ended|ending|three|six|nine|twelve|un-?audited|audited|restated|actual|the|for|results|reported|as)\b/gi, '')
    .replace(/[^a-z0-9%$₹]/gi, '');
  return extra.length <= 3 ? found[0].mention : null;
}

const isNumeric = (c: Cell) => parseNumber(c.text) !== null || isNil(c.text);
const isBareYear = (c: Cell) => /^(FY\s?)?20\d\d[*^#†]*$/.test(c.text.trim());

/** "(0.66) $" is a number with the next column's currency sign stuck to its end. */
const unstick = (cell: Cell): Cell => {
  const m = cell.text.match(/^(.*\d\)?)\s+[$₹€£]$/);
  return m ? { ...cell, text: m[1], x1: cell.x0 + ((cell.x1 - cell.x0) * m[1].length) / cell.text.length } : cell;
};

/**
 * 6/11/2022 alone could be June or November. If another date on the page can only be read one
 * way, such as 6/17/2023, every date on the page is read that way.
 */
function settleDates(lines: Line[]): Line[] {
  const pattern = /\b(\d{1,2})([./-])(\d{1,2})\2(20\d\d)\b/g;
  let monthFirst = 0;
  for (const line of lines)
    for (const m of line.text.matchAll(pattern)) {
      if (Number(m[1]) > 12) monthFirst--;
      else if (Number(m[3]) > 12) monthFirst++;
    }
  if (!monthFirst) return lines;
  const names = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  return lines.map((line) => {
    const cells = line.cells.map((cell) => ({
      ...cell,
      text: cell.text.replace(pattern, (all, a: string, _dot: string, b: string, year: string) => {
        const [day, month] = monthFirst > 0 ? [b, a] : [a, b];
        const name = names[Number(month) - 1];
        return name && Number(day) <= 31 ? `${day} ${name} ${year}` : all;
      }),
    }));
    return { ...line, cells, text: cells.map((c) => c.text).join('  ') };
  });
}

/** Splits "73.3% 72.3%" into two cells, when a file has run neighbouring numbers together. */
function splitNumbers(cell: Cell): Cell[] {
  const parts = cell.text.split(' ');
  if (parts.length < 2 || !parts.every((p) => /\d/.test(p) && parseNumber(p))) return [cell];
  const width = (cell.x1 - cell.x0) / cell.text.length;
  let at = 0;
  return parts.map((text) => {
    const x0 = cell.x0 + at * width;
    at += text.length + 1;
    return { ...cell, text, x0, x1: x0 + text.length * width };
  });
}

/** Splits a header cell that holds several periods, such as "2022 2021". */
function splitHeader(cell: Cell): Cell[] {
  const found = findMentions(cell.text);
  if (found.length < 2) return [cell];
  const between = found.slice(1).every((f, i) => {
    const gap = cell.text.slice(found[i].index + found[i].length, f.index);
    return /^[\s|/]*$/.test(gap);
  });
  if (!between || found[0].index > 2) return [cell];
  const width = (cell.x1 - cell.x0) / cell.text.length;
  return found.map((f) => ({
    ...cell,
    text: cell.text.slice(f.index, f.index + f.length),
    x0: cell.x0 + f.index * width,
    x1: cell.x0 + (f.index + f.length) * width,
  }));
}

/**
 * Matches headings such as "Quarter Ended" and "Year Ended" to the columns under them.
 * Headings are centred over their columns, so the split that keeps every heading closest
 * to the middle of its own columns is the right one. Returns, per column, a heading or -1.
 */
export function spread(headings: { x0: number; x1: number }[], columns: { x0: number; x1: number }[]): number[] {
  const n = columns.length;
  const k = headings.length;
  const centres = columns.map(mid);
  const step = n > 1 ? (centres[n - 1] - centres[0]) / (n - 1) : 60;
  const skip = step * 0.45;

  // best[h][c]: the cheapest way to place the first h headings over the first c columns.
  const best: { cost: number; from: number; upto: number }[][] = Array.from({ length: k + 1 }, () =>
    Array.from({ length: n + 1 }, () => ({ cost: Infinity, from: 0, upto: 0 })),
  );
  for (let c = 0; c <= n; c++) best[0][c].cost = c * skip;
  for (let h = 1; h <= k; h++) {
    for (let c = 1; c <= n; c++) {
      const left = best[h][c - 1];
      if (left.cost + skip < best[h][c].cost) best[h][c] = { cost: left.cost + skip, from: left.from, upto: left.upto };
      for (let from = 0; from < c; from++) {
        const middle = (centres[from] + centres[c - 1]) / 2;
        const cost = best[h - 1][from].cost + Math.abs(middle - mid(headings[h - 1]));
        if (cost < best[h][c].cost - 0.01) best[h][c] = { cost, from, upto: c };
      }
    }
  }

  const owner = new Array<number>(n).fill(-1);
  let c = n;
  for (let h = k; h >= 1; h--) {
    const { from, upto, cost } = best[h][c];
    if (cost === Infinity) break;
    for (let i = from; i < upto; i++) owner[i] = h - 1;
    c = from;
  }
  return owner;
}

/**
 * Some headers print one date over two or three uneven lines ("August 28," above "2022").
 * This puts each date back together, so that the header becomes a single line.
 */
function stackHeaders(lines: Line[]): Line[] {
  const out: Line[] = [];
  const piece = (c: Cell) => !!headerMention(c.text) || isBareYear(c) || (c.text.length < 22 && !!dayAndMonth(c.text));
  for (let i = 0; i < lines.length; i++) {
    let end = i;
    const size = sizeOf(lines[i]);
    while (end + 1 < lines.length && end - i < 3 && lines[end + 1].y1 - lines[end].y1 < size * 1.6) end++;
    let merged: Line | null = null;
    for (; end > i && !merged; end--) {
      const group = lines.slice(i, end + 1);
      if (!group.every((l) => l.cells.some(piece))) continue;
      if (!group.some((l) => l.cells.some((c) => piece(c) && !headerMention(c.text)))) continue;
      const cells = group.flatMap((l) => l.cells.flatMap(splitHeader));
      const left = Math.min(...cells.filter(piece).map((c) => c.x0));
      if (cells.some((c) => !piece(c) && c.x0 > left)) continue;
      const stacks: Cell[][] = [];
      for (const cell of cells) {
        const home = stacks.find((s) => s.some((c) => piece(c) && piece(cell) && Math.min(c.x1, cell.x1) - Math.max(c.x0, cell.x0) > 0));
        if (home) home.push(cell);
        else stacks.push([cell]);
      }
      const joined = stacks.map((s) => ({ ...union(s), text: s.map((c) => c.text).join(' ') }));
      const dates = joined.filter((c) => c.x0 >= left - 1);
      if (dates.length < 2 || !dates.every((c) => headerMention(c.text))) continue;
      joined.sort((a, b) => a.x0 - b.x0);
      merged = { ...union(joined), cells: joined, text: joined.map((c) => c.text).join('  ') };
      i = end;
    }
    out.push(merged ?? lines[i]);
  }
  return out;
}

const NEW_TABLE = /\b(statements?\s+of|balance\s+sheets?|cash\s+flows?\s+(statement|summary)|reconciliations?\b|segment\s+(information|results|data)|supplemental)/i;

interface Header {
  /** First and last line that belong to the header. */
  top: number;
  bottom: number;
  columns: Column[];
  /** Words at the left of the header, often the name of the table. */
  title: string[];
  left: number;
  unit: Unit;
  basis: Fact['basis'];
  annual: boolean;
}

function blankColumn(cell: Cell): Column {
  return {
    x0: cell.x0,
    x1: cell.x1,
    text: cell.text,
    mention: null,
    measure: 'value',
    span: null,
    currency: '',
    scale: '',
    tag: '',
  };
}

function readHeader(lines: Line[], at: number, floor: number): Header | null {
  const anchor = lines[at].cells.flatMap(splitHeader);
  const partial = (c: Cell) => !headerMention(c.text) && !/\d{4}/.test(c.text) && c.text.length < 22 && !!dayAndMonth(c.text);
  const isPeriod = (c: Cell) => !!headerMention(c.text) || partial(c);
  const periods = anchor.filter(isPeriod);
  const measured = anchor.filter((c) => !isPeriod(c) && !isNumeric(c) && measureIn(c.text) && c.text.length < 34);
  if (periods.length + measured.length < 2 || periods.length === 0) return null;
  // A row of real numbers is not a header, even if one of them looks like a year.
  if (anchor.some((c) => isNumeric(c) && !isBareYear(c))) return null;

  const first = Math.min(...periods.map((c) => c.x0));
  const columns = anchor
    .filter((c) => (isPeriod(c) || measured.includes(c)) && c.x0 >= first - 1)
    .sort((a, b) => a.x0 - b.x0)
    .map((cell) => {
      const column = blankColumn(cell);
      column.mention = headerMention(cell.text);
      column.span = spanIn(cell.text);
      const measure = measureIn(cell.text);
      if (measure && (!column.mention || /^\s*vs|change|growth|yoy|qoq/i.test(cell.text))) {
        column.measure = measure;
      }
      return column;
    });
  if (columns.length < 2) return null;

  const title = anchor.filter((c) => c.x1 < first && !isPeriod(c)).map((c) => c.text);
  const size = sizeOf(lines[at]);
  const parts = columns.map((column, i) => (column.mention ? null : { i, part: dayAndMonth(column.text) }));

  // Lines just below that finish the header: years under "30 June", or "(Unaudited)".
  let bottom = at;
  for (let i = at + 1; i < Math.min(lines.length, at + 5); i++) {
    const line = lines[i];
    if (line.y1 - lines[bottom].y1 > size * 2.2) break;
    const cells = line.cells.flatMap(splitHeader);
    const years = cells.filter((c) => isBareYear(c) && c.x1 > first - size);
    const waiting = parts.some((p) => p?.part && !columns[p.i].mention);
    const words = cells.filter((c) => c.x1 < first - size * 2 && !/^\(.*\)$/.test(c.text));
    if (words.length && !(years.length && waiting)) break;
    if (cells.some((c) => isNumeric(c) && !isBareYear(c))) break;
    if (cells.every((c) => isCurrencyMark(c.text))) break;
    if (years.length && !waiting) break;
    title.push(...words.map((c) => c.text));
    for (const year of years) {
      const nearest = columns
        .map((column, i) => ({ i, gap: Math.abs(mid(column) - mid(year)) }))
        .sort((a, b) => a.gap - b.gap)[0];
      const part = parts[nearest.i]?.part;
      if (part) {
        columns[nearest.i].mention = joinYear(part, Number(year.text.match(/20\d\d/)![0]));
        columns[nearest.i].text += ` ${year.text}`;
      }
    }
    bottom = i;
  }

  // "Quarters Ended March 31," at the left, with only the years over the columns.
  const lead = title.join(' ');
  const leadDay = dayAndMonth(lead);
  for (const column of columns) {
    column.span ??= spanIn(lead) === 'I' ? null : spanIn(lead);
    if (leadDay && column.mention?.kind === 'year' && column.mention.bare) column.mention = joinYear(leadDay, column.mention.year);
  }

  // Lines above: how long the periods are, the currency, and which figures these are.
  let top = at;
  const right = columns[columns.length - 1].x1;
  const spacing = (mid(columns[columns.length - 1]) - mid(columns[0])) / (columns.length - 1);
  for (let i = at - 1; i >= Math.max(floor, at - 6); i--) {
    const line = lines[i];
    if (lines[top].y0 - line.y1 > size * 2.6) break;
    const over = line.cells.filter((c) => mid(c) > first - spacing * 0.5 && mid(c) < right + spacing * 0.5);
    // A lone number at the far left is a page or note number.
    if (line.cells.some((c) => isNumeric(c) && !isBareYear(c) && c.x1 > first - spacing)) break;
    if (line.text.length > 160) break;
    const headings = over.filter(
      (c) =>
        c.text.length < 60 &&
        (spanIn(c.text) || quarterAlone(c.text) || measureIn(c.text) || currencyIn(c.text) || dayAndMonth(c.text) || isBareYear(c) ||
          /gaap|reported|adjusted|consolidated|standalone|audited/i.test(c.text)),
    );
    if (headings.length) {
      // A note about units, set at the far right, covers the whole table and not one column.
      const note = headings.length === 1 && /^\(.*\)$/.test(headings[0].text.trim());
      const owner = note ? columns.map(() => -1) : spread(headings, columns);
      owner.forEach((h, c) => {
        if (h < 0) return;
        const text = headings[h].text;
        const column = columns[c];
        column.span ??= spanIn(text);
        const measure = measureIn(text);
        if (measure && column.measure === 'value') column.measure = measure;
        column.currency ||= currencyIn(text);
        column.scale ||= scaleIn(text);
        const day = dayAndMonth(text);
        if (day && column.mention?.kind === 'year' && column.mention.bare)
          column.mention = joinYear(day, column.mention.year);
        const quarter = quarterAlone(text);
        if (quarter && column.mention?.kind === 'year') column.mention = { kind: 'quarter', quarter, year: column.mention.year };
        if (/gaap|adjusted|reported/i.test(text)) column.tag = text;
      });
    }
    title.push(
      ...line.cells
        .filter((c) => mid(c) < first && c.text.length < 90 && /[a-z]{2}/i.test(c.text) && !/^\(|[.;,]$/.test(c.text) && !headings.includes(c))
        .map((c) => c.text),
    );
    top = i;
  }

  // The page's own words about units and about whose results these are, nearest first.
  let unit: Unit = { currency: '', scale: '' };
  let shares = false;
  let basis: Fact['basis'] = null;
  let annual = false;
  for (let i = bottom; i >= Math.max(floor, bottom - 16); i--) {
    const text = lines[i].text;
    // "(As a percentage of total revenues)" turns the whole table into shares.
    if (!unit.scale && i < at && /^[^.]{0,40}\b(as a |in )?(percentage|percent|%) of (total |net )?(revenue|sales|income)/i.test(text) && text.length < 130 && lines[i].cells.length <= 2) {
      unit = { currency: '', scale: '%' };
      shares = true;
    }
    if (!unit.scale) {
      const note = text.match(/\((?=[^)]*(?:crore|lakh|million|billion|thousand|\$M|\$\s?M|₹|\$))[^)]*\)?|\bin\s+(?:US\s?)?[$₹]\s?\w*|(?:₹|Rs\.?|\$|INR|USD)\s*(?:in\s+)?(?:crores?|lakhs?|millions?|billions?)|\bin\s+(?:crores?|lakhs?|millions?|billions?|thousands?)/i);
      const ocr = /\b(un|t\s?in|in)\s?crores/i.test(text);
      if (note || ocr) {
        const scale = scaleIn(note?.[0] ?? '') || (ocr ? 'crore' : '');
        const currency = currencyIn(text) || (scale === 'crore' || scale === 'lakh' ? '₹' : '');
        if (scale || currency) unit = { currency: unit.currency || currency, scale };
      }
    }
    if (!basis) basis = /standalone/i.test(text) ? 'standalone' : /consolidated/i.test(text) ? 'consolidated' : null;
    if (/annual|year\s+ended|full[\s-]year/i.test(text)) annual = true;
  }
  if (!unit.scale) {
    const word = title.join(' ');
    unit = { currency: unit.currency || currencyIn(word), scale: scaleIn(word) };
  }

  // "vs. Q4 2021" and "YoY change" describe the figure to their left, so they share its date.
  columns.forEach((column, i) => {
    if (column.measure !== 'yoy' && column.measure !== 'qoq') return;
    const main = columns.slice(0, i).filter((c) => c.measure === 'value' && c.mention && (c.span === column.span || !column.span) && c.tag === column.tag);
    if (!main.length) return;
    const newest = main.reduce((a, b) => (order(b.mention!) > order(a.mention!) ? b : a));
    column.mention = newest.mention;
    column.span = newest.span;
  });
  if (shares) for (const c of columns) if (c.measure === 'value') c.measure = 'share';
  // "Three months ended" over a bare "2023" does not say which three months.
  for (const c of columns) if (c.mention?.kind === 'year' && c.mention.bare && c.span && c.span !== 'Y' && c.span !== 'I') c.mention = null;
  dropTwins(columns);
  return { top, bottom, columns, title: title.filter((t) => !/^\(|\bexcept\b/i.test(t)), left: first, unit, basis, annual };
}

/**
 * Two columns that seem to hold the same thing mean the header was misread. Showing no
 * figure is better than showing one under the wrong date, so neither column gets a date.
 */
function dropTwins(columns: Column[]) {
  const key = (c: Column) => JSON.stringify([c.mention && { ...c.mention, day: 0 }, c.span, c.measure, c.currency, c.scale, c.tag]);
  const twins = columns.filter((c) => c.mention && columns.some((other) => other !== c && key(other) === key(c)));
  for (const c of twins) c.mention = null;
}

const COUNTS =
  /\b(number of|headcount|people|employees|clients?|customers|stores?|warehouses|freshers|net addition|days|technical|sales and support|shares? outstanding|shares used|weighted[\s-]average)\b/i;
const PER_SHARE = /\bper\s+(equity\s+|common\s+|ordinary\s+|diluted\s+|basic\s+)?share\b|\beps\b/i;

function unitFor(label: string, context: string[], column: Column, page: Unit, cell: { currency: string; scale: string }): Unit {
  if (cell.scale === '%' || cell.scale === 'bps' || cell.scale === 'points') return { currency: '', scale: cell.scale };
  if (page.scale === '%' && !cell.scale) return { currency: '', scale: '%' };
  // "(in millions, except per share amounts)" is about the table's units, not about this row.
  context = context.filter((t) => !/\b(amounts|data|figures|except)\b/i.test(t));
  const near = [label, ...context.slice(0, 1)];
  const perShare = near.some((t) => PER_SHARE.test(t)) || (/^(basic|diluted)\b/i.test(label) && context.some((t) => PER_SHARE.test(t)));
  const inWords = near.map((t) => currencyIn(t)).find(Boolean) ?? '';
  const currency = cell.currency || column.currency || inWords || page.currency;
  if (perShare) return { currency, scale: 'per share' };
  if (/%|\bmargin\b|\brate\b/i.test(label) && !cell.scale && !cell.currency) return { currency: '', scale: '%' };
  if (/\bbps\b/i.test(column.text)) return { currency: '', scale: 'bps' };
  if (COUNTS.test(label) && !cell.currency) return { currency: '', scale: '' };
  const scale = cell.scale || near.map((t) => (/\(/.test(t) ? scaleIn(t) : '')).find(Boolean) || column.scale || page.scale;
  return { currency, scale };
}

function readRows(lines: Line[], header: Header, end: number, pageTitle: string, pageNumber: number): DraftFact[] {
  const { columns } = header;
  const facts: DraftFact[] = [];
  const centres = columns.map(mid);
  const spacing = Math.min(...centres.slice(1).map((c, i) => c - centres[i]));
  const reach = Math.max(spacing * 0.62, 26);
  let groups: { x: number; text: string }[] = [];
  let pending: { text: string; line: Line } | null = null;
  let used = false;
  // Running sums of the current block, to recognise a total that is printed without a name.
  let block: { heading: string; rows: number; sums: Map<number, number> } | null = null;

  for (let i = header.bottom + 1; i < end; i++) {
    const line = lines[i];
    const cells = line.cells.map(unstick).flatMap(splitNumbers);
    const numbers: { cell: Cell; column: number }[] = [];
    const words: Cell[] = [];
    let mark = '';
    for (const cell of cells) {
      if (isCurrencyMark(cell.text)) {
        if (mid(cell) > header.left - reach) mark = currencyIn(cell.text) || mark;
        continue;
      }
      const column = centres
        .map((centre, c) => ({ c, gap: Math.max(0, Math.max(columns[c].x0 - cell.x1, cell.x0 - columns[c].x1)), off: Math.abs(centre - mid(cell)) }))
        .sort((a, b) => a.gap - b.gap || a.off - b.off)[0];
      const inside = cell.x1 > header.left - reach && column.gap <= reach && column.off <= Math.max(reach * 1.6, 40);
      const looksNumeric = isNumeric(cell) || (/\d/.test(cell.text) && cell.text.length < 14 && /^[^a-z]*$/i.test(cell.text.replace(/x$/, '')));
      if (inside && looksNumeric && !(words.length === 0 && cell.x1 < header.left && !isNumeric(cell))) {
        numbers.push({ cell, column: column.c });
      } else {
        words.push(cell);
      }
    }

    const named = words.filter((c) => /[a-z]/i.test(c.text) || /^[$₹]\d+M/i.test(c.text) || numbers.length);
    // Drop list marks such as "VII" or "(A)" that stand in their own narrow column.
    if (named.length > 1 && /^\(?[A-Za-z0-9]{1,4}[).]?$/.test(named[0].text) && named[1].x0 < header.left) named.shift();
    const label = named.filter((c) => c.x0 < header.left).map((c) => c.text).join(' ').trim();

    if (numbers.length === 0) {
      const prose = line.text.length > 110 || (/[.;:]$/.test(line.text) && line.text.length > 90) || /^[•▪]/.test(line.text);
      if (prose) {
        // Two lines of sentences in a row mean that the table is over.
        if (used && i + 1 < end && lines[i + 1].text.length > 90) break;
        pending = null;
        continue;
      }
      // The start of another table whose dates could not be read. Stop, so that its
      // figures are never shown under the dates of this one.
      if (used && (line.cells.some((c) => c.x1 > header.left && headerMention(c.text)) || (NEW_TABLE.test(line.text) && line.cells.length === 1))) break;
      if (label && label.length < 100) {
        const x = named[0].x0;
        const above = groups[groups.length - 1];
        // A heading that ran on to a second line.
        if (above && pending && pending.line === lines[i - 1] && Math.abs(above.x - x) < 3 && line.y1 - pending.line.y1 < sizeOf(line) * 1.6 && !/:$/.test(pending.text)) {
          above.text = `${above.text} ${label.replace(/:$/, '')}`;
          pending = { text: above.text, line };
          continue;
        }
        groups = groups.filter((g) => g.x < x - 2);
        groups.push({ x, text: label.replace(/:$/, '') });
        block = { heading: label.replace(/:$/, ''), rows: 0, sums: new Map() };
        pending = { text: label, line };
      }
      continue;
    }

    let name = label;
    let row: Line[] = [line];
    let loose = groups.length > 0 && groups[groups.length - 1].x > (named[0]?.x0 ?? 0) - 3;
    let context = groups.filter((g) => g.x <= (named[0]?.x0 ?? Infinity) + 2).map((g) => g.text).reverse();
    if (!name && pending && line.y1 - pending.line.y1 < sizeOf(line) * 1.3) {
      // The label was too long for one line, with the numbers set beside the middle of it.
      const next = lines[i + 1];
      const tail =
        next && next.cells.length === 1 && !isNumeric(next.cells[0]) && next.y1 - line.y1 < sizeOf(line) * 1.3 && Math.abs(next.x0 - pending.line.x0) < 4
          ? next.text
          : '';
      name = `${pending.text} ${tail}`.trim();
      row = tail ? [pending.line, line, next] : [pending.line, line];
      // The words were part of this row's name, so they are not a heading for the rows below.
      groups = groups.filter((g) => g.text !== pending!.text.replace(/:$/, ''));
      context = groups.map((g) => g.text).reverse();
      loose = false;
      if (tail) i++;
    }
    pending = null;
    const values = numbers.flatMap(({ cell, column }) => {
      const value = parseNumber(cell.text)?.value;
      return value === undefined ? [] : [{ column, value }];
    });
    if (!name && block && block.rows >= 2 && values.length >= 2) {
      const adds = values.every(({ column, value }) => Math.abs((block!.sums.get(column) ?? NaN) - value) <= 1 + block!.rows * 0.5);
      if (adds) name = /^total\b/i.test(block.heading) ? block.heading : `Total ${block.heading.charAt(0).toLowerCase()}${block.heading.slice(1)}`;
      block = null;
    } else if (name && block) {
      block.rows++;
      for (const { column, value } of values) block.sums.set(column, (block.sums.get(column) ?? 0) + value);
    }
    if (!name) continue;
    used = true;

    const rowBox = union(row);
    const seen = new Set<number>();
    for (const { cell, column: c } of numbers) {
      if (seen.has(c)) continue;
      seen.add(c);
      const column = columns[c];
      if (isNil(cell.text)) continue;
      const parsed = parseNumber(cell.text);
      const title = [...header.title, pageTitle].filter((t, n, all) => t && all.indexOf(t) === n);
      const full = [...context, ...(column.tag ? [column.tag] : []), ...title];
      const unit = unitFor(name, context.length ? context : title, column, header.unit, {
        currency: parsed?.currency || (parsed?.scale ? '' : mark),
        scale: parsed?.scale ?? '',
      });
      let measure = column.measure;
      if (measure === 'value' && measureIn(name) && /yoy|qoq|growth/i.test(name) && unit.scale === '%') measure = /qoq/i.test(name) ? 'qoq' : 'yoy';
      facts.push({
        page: pageNumber,
        label: name,
        context: full,
        loose: loose && context.length > 0,
        mention: column.mention,
        span: column.span ?? spanIn([...title, ...context].join(' ')) ?? null,
        measure,
        column: column.text,
        value: parsed?.value ?? null,
        raw: cell.text,
        unit,
        basis: header.basis,
        source: 'table',
        box: { x0: cell.x0, y0: cell.y0, x1: cell.x1, y1: cell.y1 },
        rowBox,
      });
    }
    // A total closes the block it adds up, so its heading does not apply to later rows.
    if (/^(net |sub-?)?total\b/i.test(name) && groups.length > 1) groups.pop();
    else if (/^total\b/i.test(name)) groups = groups.filter((g) => g.x < (named[0]?.x0 ?? 0) - 12);
  }
  return facts;
}

/**
 * Bar and line charts: the numbers float above a row of dates. A number is only used when
 * it is the single one above its date, because two lines in one chart cannot be told apart.
 */
function readChart(lines: Line[], at: number, floor: number, pageTitle: string, page: Page): DraftFact[] {
  const labels = lines[at].cells.flatMap(splitHeader).map((c) => ({ cell: c, mention: headerMention(c.text) })).filter((l) => l.mention);
  // One chart ends where its dates stop moving forward.
  const charts: (typeof labels)[] = [];
  for (const label of labels) {
    const chart = charts[charts.length - 1];
    const previous = chart?.[chart.length - 1];
    if (previous && order(previous.mention!) < order(label.mention!)) chart.push(label);
    else charts.push([label]);
  }

  const facts: DraftFact[] = [];
  for (const chart of charts.filter((c) => c.length >= 2)) {
    const step = (mid(chart[chart.length - 1].cell) - mid(chart[0].cell)) / (chart.length - 1);
    const x0 = chart[0].cell.x0 - step * 0.5;
    const x1 = chart[chart.length - 1].cell.x1 + step * 0.5;
    const above = lines.slice(floor, at).flatMap((l) => l.cells).filter((c) => mid(c) > x0 && mid(c) < x1);
    const numbers = above.filter((c) => parseNumber(c.text));
    const words = above.filter((c) => /[a-z]{2}/i.test(c.text) && c.text.length < 40 && (!numbers.length || c.y1 < Math.max(...numbers.map((n) => n.y1))));
    const titles = words.filter((c) => !/^in\s/i.test(c.text) && !currencyIn(c.text));
    const lowest = Math.max(...titles.map((c) => c.y1));
    // The chart's own title is the lowest one. Anything higher belongs to the page.
    const beside = titles.filter((c) => lowest - c.y1 < (c.y1 - c.y0) * 0.8);
    const name = beside[0];
    if (!name) continue;
    const legends = beside.slice(1);
    if (legends.length) continue;
    const unitText = [...words.map((c) => c.text), pageTitle].join(' ');
    for (const { cell: date, mention } of chart) {
      const over = numbers.filter((n) => Math.abs(mid(n) - mid(date)) < step * 0.42);
      const values = new Set(over.map((n) => parseNumber(n.text)!.value));
      if (values.size !== 1) continue;
      const parsed = parseNumber(over[0].text)!;
      facts.push({
        page: page.number,
        label: name.text,
        context: [pageTitle],
        loose: false,
        mention: mention!,
        span: /annual/i.test(pageTitle) ? 'Y' : 'Q',
        measure: /growth/i.test(name.text) ? 'yoy' : 'value',
        column: date.text,
        value: parsed.value,
        raw: over[0].text,
        unit: parsed.scale === '%' ? { currency: '', scale: '%' } : /\beps\b/i.test(name.text) ? { currency: currencyIn(unitText), scale: 'per share' } : { currency: currencyIn(unitText), scale: scaleIn(unitText) },
        basis: null,
        source: 'chart',
        box: over[0],
        rowBox: union([over[0], date]),
      });
    }
  }
  return facts;
}

const order = (m: Mention) =>
  m.kind === 'date' ? m.month : m.kind === 'quarter' ? m.year * 12 + m.quarter * 3 : m.kind === 'half' ? m.year * 12 + m.half * 6 : m.year * 12 + 12;

function isChartRow(lines: Line[], at: number): boolean {
  const cells = lines[at].cells.flatMap(splitHeader);
  const dates = cells.filter((c) => headerMention(c.text));
  if (dates.length < 3 || dates.length < cells.length * 0.8) return false;
  const numeric = (l: Line | undefined) => !!l && l.cells.some((c) => parseNumber(c.text));
  const named = (l: Line) => l.cells[0] && /[a-z]{2}/i.test(l.cells[0].text) && l.cells[0].x1 < dates[0].x0 + 4;
  const above = lines.slice(Math.max(0, at - 4), at).filter((l) => numeric(l) && !named(l)).length;
  const below = lines.slice(at + 1, at + 5).filter((l) => numeric(l) && named(l)).length;
  return above >= 1 && below === 0;
}

export function pageTitle(page: Page): string {
  const head = page.lines.filter((l) => l.y1 < page.height * 0.25 && /[a-z]{3}/i.test(l.text));
  return [...head].sort((a, b) => sizeOf(b) - sizeOf(a))[0]?.text ?? '';
}

export function readFacts(page: Page): DraftFact[] {
  const lines = stackHeaders(settleDates(page.lines));
  if (!lines.length) return [];
  const title = pageTitle(page);

  const facts: DraftFact[] = [];
  const headers: Header[] = [];
  let floor = 0;
  let chartFloor = 0;
  for (let i = 0; i < lines.length; i++) {
    if (isChartRow(lines, i)) {
      facts.push(...readChart(lines, i, chartFloor, title, page));
      chartFloor = floor = i + 1;
      continue;
    }
    const header = readHeader(lines, i, floor);
    if (header) {
      headers.push(header);
      floor = header.bottom + 1;
      i = header.bottom;
    }
  }
  headers.forEach((header, h) => {
    const end = headers[h + 1]?.top ?? lines.length;
    facts.push(...readRows(lines, header, end, title, page.number));
  });
  return facts;
}
