import { answerRequest, isTrailing, readQuestion, type Change, type Evidence, type Point } from './answer';
import type { Doc, Period } from './types';
import { companyTerms, sameCompany } from './words';

export interface CompareCell extends Point {
  notes: string[];
  evidence: Evidence[];
}

export interface CompareRow {
  name: string;
  /** One cell for each period, in the same order. Null when the documents do not give it. */
  cells: (CompareCell | null)[];
  /** The newest figure against the same period a year before. */
  change: Change | null;
  /** False for counts and rates, where a rise is neither good nor bad news. */
  money: boolean;
}

export interface CompareTable {
  company: string;
  periods: { period: Period; name: string; dates: string }[];
  rows: CompareRow[];
}

const FIGURES: { name: string; ask: string; terms: string[]; ratio?: boolean }[] = [
  { name: 'Revenue', ask: 'revenue', terms: ['revenue'] },
  { name: 'EBITDA', ask: 'ebitda', terms: ['ebitda'] },
  { name: 'Operating profit (EBIT)', ask: 'operating profit', terms: ['ebit'] },
  { name: 'Operating margin', ask: 'operating margin', terms: ['ebit', 'margin'], ratio: true },
  { name: 'Profit before tax', ask: 'profit before tax', terms: ['pbt'] },
  { name: 'Net profit', ask: 'net profit', terms: ['netprofit'] },
  { name: 'Net profit margin', ask: 'net profit margin', terms: ['netprofit', 'margin'], ratio: true },
  { name: 'Earnings per share (diluted)', ask: 'diluted eps', terms: ['eps', 'dilut'] },
  { name: 'Free cash flow', ask: 'free cash flow', terms: ['fcf'] },
  { name: 'Employees', ask: 'headcount', terms: ['headcount'] },
  { name: 'Attrition', ask: 'attrition', terms: ['attrition'], ratio: true },
];

/** One company's documents, whichever of its names each document uses. */
export function groupByCompany(docs: Doc[]): Doc[][] {
  const groups: Doc[][] = [];
  for (const doc of docs) {
    const home = groups.find((g) => g.some((d) => sameCompany(d.company, doc.company)));
    if (home) home.push(doc);
    else groups.push([doc]);
  }
  return groups;
}

/** Lines up the main figures of one company, period by period. */
export function compare(docs: Doc[], span: 'Q' | 'Y'): CompareTable {
  const own = companyTerms(docs.map((d) => d.company));
  const base = readQuestion('figures', docs);
  const newest = Math.max(...docs.map((d) => d.period?.end ?? 0));

  // Periods with real tables behind them, and not a year that is only forecast.
  const count = new Map<number, number>();
  for (const d of docs)
    for (const f of d.facts)
      if (f.period?.span === span && f.measure === 'value' && f.source === 'table' && f.period.end <= newest) count.set(f.period.end, (count.get(f.period.end) ?? 0) + 1);
  const ends = [...count].filter(([, n]) => n >= 5).map(([end]) => end).sort((a, b) => b - a).slice(0, 8);

  const look = ({ ask, terms, ratio }: (typeof FIGURES)[number], end: number, change: 'yoy'[]) =>
    answerRequest(ask, { ...base, terms, periods: [{ span, end }], when: 'named', change, trend: false, wantsRatio: !!ratio, spoken: ask }, own);

  const rows = FIGURES.map((figure) => ({
    name: figure.name,
    figure,
    cells: ends.map((end) => {
      const { ask } = figure;
      const answer = look(figure, end, []);
      const point = answer.kind === 'figure' ? answer.points[answer.points.length - 1] : null;
      if (!point || (isTrailing(point.fact) && !/headcount|attrition/.test(ask) && span === 'Q')) return null;
      return { ...point, notes: answer.notes, evidence: answer.evidence };
    }),
  })).filter((r) => r.cells.some(Boolean));

  // One row must not mix currencies or units.
  for (const row of rows) {
    const units = row.cells.flatMap((c) => (c ? [c.fact.unit.currency] : []));
    const main = [...new Set(units)].sort((a, b) => units.filter((u) => u === b).length - units.filter((u) => u === a).length)[0];
    row.cells = row.cells.map((c) => (c && c.fact.unit.currency === main ? c : null));
  }

  const used = ends.map((_, i) => rows.some((r) => r.cells[i]));
  return {
    company: docs[0].company,
    periods: ends.filter((_, i) => used[i]).map((end) => {
      const any = rows.flatMap((r) => r.cells).find((c) => c?.period.end === end && c.period.span === span);
      return { period: { span, end }, name: any?.name ?? '', dates: any?.dates ?? '' };
    }),
    rows: rows.map(({ name, figure, cells }) => {
      const newestCell = cells.find(Boolean);
      const change = newestCell ? (look(figure, newestCell.period.end, ['yoy']).changes[0] ?? null) : null;
      return { name, cells: cells.filter((_, i) => used[i]), change: change?.result == null ? null : change, money: !/Employees|Attrition/.test(name) };
    }),
  };
}
