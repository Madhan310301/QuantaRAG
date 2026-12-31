import { currencyIn } from './numbers';
import { findMentions, resolve } from './periods';
import { readPassages } from './passages';
import { readFacts, type DraftFact } from './tables';
import type { Doc, Page, Period } from './types';

const mod12 = (n: number) => ((n % 12) + 12) % 12;

function commonest<T>(values: T[]): T | undefined {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** The month the financial year ends in, taken from the document's own yearly columns. */
function findYearEnd(drafts: DraftFact[], text: string): number {
  const months = drafts.flatMap((d) => (d.mention?.kind === 'date' && d.span === 'Y' ? [mod12(d.mention.month)] : []));
  const voted = commonest(months);
  if (voted !== undefined) return voted;
  const words = [...text.matchAll(/(?:year|5[23] weeks)\s+(?:ended|ending)\s+(?:on\s+)?([^.;]{4,24})/gi)].flatMap((m) =>
    findMentions(m[1]).flatMap((f) => (f.mention.kind === 'date' ? [mod12(f.mention.month)] : [])),
  );
  return commonest(words) ?? (currencyIn(text) === '₹' || /crore|lakh/i.test(text) ? 2 : 11);
}

const NOT_A_NAME = /\b(announce\w*|launch|to acquire|results|release|report|statement|quarter|exchange|commission|board|limited review|harbor|manager|department|securities)\b/i;

function findCompany(pages: Page[], fileName: string): string {
  const start = pages.slice(0, 4).flatMap((p) => p.lines.flatMap((l) => l.cells.map((c) => c.text)));
  const names = start.flatMap((t) => {
    const m = t.match(/\b([A-Z][\w&.'’-]*(?:,?\s+(?:[A-Z&][\w&.'’-]*|of|and)){0,4},?\s+(?:Limited|Ltd\.?|LIMITED|LTD\.?|Inc\.?|INC\.?|Corporation|CORPORATION|plc|PLC|N\.V\.|& Co\.?|Company))(?=[\s,.)]|$)/);
    return m && m[1].length < 60 && !/stock exchange|\bBSE\b|\bNSE\b|LLP/i.test(m[1]) && !NOT_A_NAME.test(m[1]) && !/^(the|our|this)\s/i.test(m[1]) ? [m[1].trim()] : [];
  });
  const parents = start.flatMap((t) => t.match(/^([A-Z][\w&.'’, -]{2,50}?),? and (?:its )?subsidiaries$/i)?.[1] ?? []);
  if (parents.length) return niceCase(commonest(parents)!);
  const about = pages.flatMap((p) => p.lines.map((l) => l.text.match(/^About\s+([A-Z][\w&.'’ -]{1,40})$/)?.[1] ?? '')).find(Boolean);
  const name = commonest(names.map(niceCase)) ?? about;
  return name ?? fileName.replace(/\.pdf$/i, '').split(/[-_ ]/)[0];
}

const niceCase = (s: string) =>
  s === s.toUpperCase() ? s.split(' ').map((w) => (w.length <= 3 ? w : w[0] + w.slice(1).toLowerCase())).join(' ') : s;

/** The newest period with a good number of figures: this is what the document reports on. */
function findNewest(doc: Pick<Doc, 'facts'>): Period | null {
  const count = new Map<string, { period: Period; n: number }>();
  for (const f of doc.facts) {
    if (!f.period || f.measure !== 'value' || f.period.span === 'I') continue;
    const key = `${f.period.span}${f.period.end}`;
    const entry = count.get(key) ?? { period: f.period, n: 0 };
    entry.n++;
    count.set(key, entry);
  }
  const most = Math.max(0, ...[...count.values()].map((e) => e.n));
  const enough = [...count.values()].filter((e) => e.n >= Math.max(3, most * 0.2));
  // Quarters come first, because a yearly column may be a forecast for a year still to come.
  const quarters = enough.filter((e) => e.period.span === 'Q');
  return (quarters.length ? quarters : enough).sort((a, b) => b.period.end - a.period.end)[0]?.period ?? null;
}

/** Reads a whole document: its tables, its sentences, its company and its period. */
export function buildDoc(id: string, name: string, pages: Page[], scanned: boolean): Doc {
  const drafts = pages.flatMap(readFacts);
  const text = pages.map((p) => p.lines.map((l) => l.text).join('\n')).join('\n');
  const yearEnd = findYearEnd(drafts, text);

  const facts = drafts.map(({ mention, span, ...rest }, i) => ({
    ...rest,
    id: `${id}:${i}`,
    docId: id,
    period: mention ? resolve(mention, span ?? guessSpan(drafts, rest, mention), yearEnd) : null,
  }));
  // Row names and table headings are found through their figures, not as sentences.
  const names = new Set(facts.flatMap((f) => [f.label, ...f.context].map((t) => t.toLowerCase())));
  const passages = pages.flatMap((p) => readPassages(p, id)).filter((p) => !names.has(p.text.toLowerCase()));
  const doc = { id, name, company: findCompany(pages, name), yearEnd, scanned, pages, facts, passages, period: null };
  return { ...doc, period: findNewest(doc) };
}

/** Dates with no words about their length: neighbours three months apart are quarters. */
function guessSpan(drafts: DraftFact[], fact: Pick<DraftFact, 'page' | 'label' | 'rowBox'>, mention: DraftFact['mention']) {
  if (mention?.kind !== 'date') return null;
  const row = drafts.flatMap((d) =>
    d.page === fact.page && d.rowBox.y1 === fact.rowBox.y1 && d.mention?.kind === 'date' ? [d.mention.month] : [],
  );
  const months = [...new Set(row)].sort((a, b) => a - b);
  return months.some((m, i) => i > 0 && m - months[i - 1] === 3) ? ('Q' as const) : null;
}
