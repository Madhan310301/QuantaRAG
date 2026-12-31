import { currencyIn, formatValue, inFull, isRatio } from './numbers';
import { findMentions, inPeriod, periodName, periodDates, resolve, spanIn } from './periods';
import type { Doc, Fact, Passage, Period, Unit } from './types';
import { companyTerms, FIGURES, isPlain, sameCompany, terms, withoutName } from './words';

export interface Evidence {
  docId: string;
  page: number;
  /** What to mark on the page. Null when the whole passage is the evidence. */
  fact: Fact | null;
  passage: Passage | null;
  caption: string;
}

export interface Point {
  period: Period;
  name: string;
  /** The name with its small word: "in Q1 FY27". */
  when: string;
  dates: string;
  fact: Fact;
}

export interface Change {
  kind: 'yoy' | 'qoq' | 'between';
  from: Point;
  to: Point;
  /** Percent, or points when the figure is itself a percentage. Null when it has no meaning. */
  result: number | null;
  points: boolean;
  working: string;
}

export interface Ranked {
  label: string;
  fact: Fact;
  /** The figure the list is sorted by: a growth rate or a size. */
  value: number;
  shown: string;
}

export interface Answer {
  question: string;
  kind: 'figure' | 'change' | 'trend' | 'ranking' | 'quotes' | 'none';
  headline: string;
  /** What the figure is called in the document. */
  label: string;
  unit: Unit | null;
  points: Point[];
  changes: Change[];
  ranking: Ranked[];
  evidence: Evidence[];
  /** Things the reader should know before using the figure. */
  notes: string[];
  passages: Passage[];
  /** Why there is no answer. */
  reason: string;
}

export interface Library {
  docs: Doc[];
}

interface Row {
  key: string;
  doc: Doc;
  facts: Fact[];
  score: number;
  extra: number;
  /** Words in the row's own name that the question did not use. */
  narrow: string[];
  /** The table is about one part of the company, such as a single segment. */
  part: boolean;
}

const EMPTY: Omit<Answer, 'question' | 'kind' | 'headline'> = {
  label: '',
  unit: null,
  points: [],
  changes: [],
  ranking: [],
  evidence: [],
  notes: [],
  passages: [],
  reason: '',
};

/* ---------- Understanding the question ---------- */

export interface Request {
  terms: string[];
  periods: Period[];
  /** "latest" when the question names no period. */
  when: 'named' | 'latest' | 'previous';
  yearly: boolean;
  change: ('yoy' | 'qoq')[];
  trend: boolean;
  currency: string;
  basis: 'consolidated' | 'standalone' | null;
  wantsRatio: boolean;
  total: boolean;
  trailing: boolean;
  /** The question's own words, before synonyms are made equal. */
  spoken: string;
  docs: Doc[];
}

export function readQuestion(question: string, docs: Doc[]): Request {
  const newest = [...docs].sort((a, b) => (b.period?.end ?? 0) - (a.period?.end ?? 0));
  const named = docs.filter((d) => companyTerms([d.company]).size && [...companyTerms([d.company])].some((t) => t.length > 3 && question.toLowerCase().includes(t)));
  const lead = named[0] ?? newest[0];
  const chosen = lead ? docs.filter((d) => sameCompany(d.company, lead.company)) : [];
  const yearEnd = chosen[0]?.yearEnd ?? 2;

  const span = spanIn(question);
  const periods = findMentions(question).map(({ mention }) => resolve(mention, span === 'I' ? 'Q' : (span ?? 'Q'), yearEnd));
  // "Q1" with no year means the newest first quarter in the documents.
  const loose = question.match(/\bQ([1-4])\b(?![\s\-–,']*(?:of\s+)?(?:FY|CY|fiscal)?[\s'’-]*\d)/i);
  if (loose && !periods.length) {
    const back = (4 - Number(loose[1])) * 3;
    const ends = chosen.flatMap((d) => d.facts.flatMap((f) => (f.period?.span === 'Q' && (((yearEnd - back - f.period.end) % 12) + 12) % 12 === 0 ? [f.period.end] : [])));
    if (ends.length) periods.push({ span: 'Q', end: Math.max(...ends) });
  }

  const q = question.toLowerCase();
  const change: Request['change'] = [];
  if (/\bqoq\b|sequential|quarter[\s-]+(on|over)[\s-]+quarter|(previous|prior|preceding) quarter/.test(q)) change.push('qoq');
  if (/\byoy\b|year[\s-]+(on|over)[\s-]+year|(last|previous|prior|a) year (ago|earlier|before)?|same (quarter|period)/.test(q) && !/^\s*what.*\b(last|previous) (financial |fiscal )?year\??$/.test(q)) change.push('yoy');
  if (!change.length && periods.length < 2 && /\b(grow|grew|growth|growing|increased?|decreased?|changed?|rise|rose|fall|fell|drop(ped)?|improved?|declined?)\b/.test(q)) change.push('yoy');

  const own = companyTerms(chosen.map((d) => d.company));
  // Dates are handled above, so they must not count as words to look for.
  const topic = findMentions(question).reduceRight((t, m) => `${t.slice(0, m.index)} ${t.slice(m.index + m.length)}`, question);
  return {
    terms: withoutName(terms(topic), own),
    periods,
    when: periods.length ? 'named' : /\b(previous|prior) quarter\b/.test(q) && !change.length ? 'previous' : 'latest',
    yearly: !periods.length && /\b(full[\s-]year|annual|for the year|(last|this|latest|financial|fiscal) year|fy)\b/.test(q) && !/quarter/.test(q),
    change,
    trend: /\btrend|over time|each quarter|every quarter|quarterly|past (few|several|\w+) quarters|(last|recent) (few |several |\w+ )?quarters|history|over the quarters|across/.test(q),
    currency: currencyIn(question),
    basis: /standalone/.test(q) ? 'standalone' : /consolidated/.test(q) ? 'consolidated' : null,
    wantsRatio: /%|percent|\bmargin|\bratio|\bshare of|\bmix\b|\brate\b|contribution/.test(q),
    spoken: q,
    trailing: /\bltm\b|\bttm\b|twelve months|trailing/.test(q),
    total: /\btotal|overall\b/.test(q),
    docs: chosen,
  };
}

/* ---------- Finding the right row ---------- */

/** Some releases print "EPS (LTM)" under a quarter: the last twelve months, not that quarter. */
export const isTrailing = (f: Fact) =>
  !/roic|roe\b|attrition|clients?|headcount/i.test(`${f.label} ${f.context[0] ?? ''}`) && /\bLTM\b|\bTTM\b|last twelve months|trailing/i.test(`${f.label} ${f.context[0] ?? ''}`);

const factTerms = new WeakMap<Fact, { label: string[]; near: string[]; far: string[] }>();

function termsOf(fact: Fact) {
  let t = factTerms.get(fact);
  if (!t) {
    const own = terms(fact.label);
    // "% of revenue" beside a profit is its margin. Beside anything else it is a share of the mix.
    const share = fact.measure !== 'share' ? [] : own.some((w) => /profit|ebit|pbt/.test(w)) ? ['margin'] : ['mix'];
    t = {
      label: [...own, ...share],
      near: terms(fact.context[0] ?? ''),
      far: fact.context.slice(1, 4).flatMap(terms),
    };
    factTerms.set(fact, t);
  }
  return t;
}

/** Groups the figures of one printed row, keeping currencies and kinds of figure apart. */
const rowKeys = new WeakMap<Doc, Map<string, Fact[]>>();
function rowsOf(doc: Doc): Map<string, Fact[]> {
  let rows = rowKeys.get(doc);
  if (!rows) {
    rows = new Map();
    for (const f of doc.facts) {
      if (f.measure === 'yoy' || f.measure === 'qoq' || f.measure === 'other') continue;
      const tag = /gaap|adjusted|reported/i.test(f.context[0] ?? '') ? f.context[0] : '';
      const key = [f.page, f.source, f.label, Math.round(f.rowBox.y0), f.source === 'chart' ? '' : Math.round(f.rowBox.x0), f.unit.currency, f.unit.scale === 'billion' ? 'million' : f.unit.scale, f.measure, tag].join('|');
      const row = rows.get(key);
      if (row) row.push(f);
      else rows.set(key, [f]);
    }
    rowKeys.set(doc, rows);
  }
  return rows;
}

function homeCurrency(docs: Doc[]): string {
  const count: Record<string, number> = {};
  for (const d of docs) for (const f of d.facts) if (f.unit.currency) count[f.unit.currency] = (count[f.unit.currency] ?? 0) + 1;
  return count['₹'] ? '₹' : (Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '');
}

export function findRows(request: Request): Row[] {
  const { docs } = request;
  const own = companyTerms(docs.map((d) => d.company));
  const wanted = request.terms;
  if (!wanted.length) return [];
  const currency = request.currency || homeCurrency(docs);
  const newestEnd = Math.max(...docs.map((d) => d.period?.end ?? 0));
  const rows: Row[] = [];

  for (const doc of docs) {
    for (const [key, facts] of rowsOf(doc)) {
      const sample = facts[0];
      // Asked for the parent company alone, never answer with the whole group, or the other way round.
      if (request.basis === 'standalone' ? sample.basis !== 'standalone' : request.basis === 'consolidated' && sample.basis === 'standalone') continue;
      const t = termsOf(sample);
      const label = withoutName(t.label, own);
      const near = withoutName(t.near, own);
      const far = withoutName(t.far, own);
      let score = 0;
      let missing = 0;
      for (const w of wanted) {
        if (label.includes(w)) score += 1;
        else if (near.includes(w)) score += 0.85;
        else if (far.includes(w)) score += 0.7;
        else missing++;
      }
      if (missing) continue;
      score /= wanted.length;
      // Words in the row that the question did not use mean it is about something narrower.
      const extraLabel = label.filter((w) => !wanted.includes(w) && !isPlain(w)).length;
      // Another figure's name in the heading, as in "Gross cash and net cash", does not narrow it.
      const extraNear = near.filter((w) => !wanted.includes(w) && !isPlain(w) && !FIGURES.has(w)).length;
      const extra = extraLabel + extraNear * (sample.loose ? 0.2 : 0.5) - (sample.loose ? Math.max(0, extraNear - 1) * 0.2 : 0);
      score -= extraLabel * 0.16 + extraNear * (sample.loose ? 0.02 : 0.07);
      if (isRatio(sample.unit) !== request.wantsRatio && sample.unit.scale) score -= isRatio(sample.unit) ? 0.3 : 0.12;
      if (sample.measure === 'share' && !request.wantsRatio) score -= 0.3;
      if (!request.basis && sample.basis === 'standalone') score -= 0.35;
      if (sample.unit.currency && sample.unit.currency !== currency) score -= request.currency ? 0.5 : 0.09;
      if (/non-gaap|adjusted/i.test(sample.context.slice(0, 2).join(' ')) && !wanted.includes('adjust')) score -= 0.12;
      if (sample.source === 'chart') score -= 0.04;
      if (isTrailing(sample) && !request.trailing) score -= 0.12;
      if (doc.scanned) score -= 0.03;
      // Between two names for the same thing, prefer the one the reader used.
      const spoken = sample.label.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
      if (spoken.length) score += 0.03 * (spoken.filter((w) => request.spoken.includes(w)).length / spoken.length);
      if (request.total && /\btotal\b/i.test(sample.label)) score += 0.04;
      if (sample.context.some((c) => /income statement|statement of (financial results|income|operations|profit)/i.test(c))) score += 0.03;
      // Prefer the newest document, whose older figures may have been corrected.
      score -= Math.min(0.03, ((newestEnd - (doc.period?.end ?? 0)) / 12) * 0.02);
      rows.push({
        key: `${doc.id}|${key}`,
        doc,
        facts,
        score,
        extra,
        narrow: label.filter((w) => !wanted.includes(w) && !isPlain(w)),
        part: !sample.loose && near.some((w) => !wanted.includes(w) && !isPlain(w) && /segment|domestic|international|region|division|same store/i.test(sample.context[0] ?? '')),
      });
    }
  }
  return rows.sort((a, b) => b.score - a.score || a.facts[0].page - b.facts[0].page);
}

const matches = (f: Fact, p: Period) =>
  !!f.period && f.period.end === p.end && (f.period.span === p.span || f.period.span === 'I' || (p.span === 'I' && f.period.span !== 'N'));

function pick(rows: Row[], period: Period, sameMoney = true): { row: Row; fact: Fact } | null {
  const best = rows[0];
  for (const row of rows) {
    if (row.score < best.score - 0.2) break;
    // Never fall back to a narrower row, such as one segment, or to another kind of unit.
    if (row.extra > best.extra + 0.25 || isRatio(row.facts[0].unit) !== isRatio(best.facts[0].unit) ) continue;
    if (sameMoney && row.facts[0].unit.currency !== best.facts[0].unit.currency) continue;
    const fact = row.facts.find((f) => matches(f, period) && f.period!.span === period.span) ?? row.facts.find((f) => matches(f, period));
    if (fact) return { row, fact };
  }
  return null;
}

/* ---------- Building the answer ---------- */

const back = (p: Period, months: number): Period => ({ span: p.span, end: p.end - months });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function cleanLabel(label: string): string {
  const text = label
    .replace(/\((refer )?note[^)]*\)/gi, '')
    .replace(/\(in ['’]?t\)|\([$₹]\s?[BM]?\)/gi, '')
    // Scans often turn the ₹ sign into 't.
    .replace(/['’]t\s?(?=\d)/g, '₹')
    .replace(/[*#^†]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Turn "TOTAL REVENUES" into "Total revenues", but leave "LTM ROIC" alone.
  return cap(text === text.toUpperCase() && /[A-Z]{6}/.test(text) ? text.toLowerCase() : text);
}

/** A row such as "Diluted" only makes sense with the heading above it. */
export function fullLabel(fact: Fact, own: Set<string> = new Set()): string {
  const plain = cleanLabel(fact.label);
  const label = fact.measure !== 'share' ? plain : /^(ebit(da)?|gross profits?|net (income|profit|earnings)|operating (income|profit)|profit)$/i.test(plain) ? `${plain} margin` : `${plain} as a share of revenue`;
  const words = terms(fact.label).filter((w) => !own.has(w) && !isPlain(w));
  const needs = words.length === 0 || /^(basic|diluted|total|services|owners of|top \d)/i.test(label) || (fact.context[0] && /margin|roic|mix|arr|headcount|segment (result|revenue)/i.test(fact.context[0]));
  const heading = fact.context.find((c) => terms(c).some((w) => !isPlain(w)) && !/^(non-)?gaap$/i.test(c.trim()));
  if (!needs || !heading) return label;
  const head = cleanLabel(heading);
  return head.toLowerCase().includes(label.toLowerCase().replace(/^total /, '')) ? head : `${head}: ${label}`;
}

function changeBetween(kind: Change['kind'], from: Point, to: Point): Change | null {
  const a = from.fact;
  const b = to.fact;
  if (a.value === null || b.value === null) return null;
  if (a.unit.currency !== b.unit.currency || isRatio(a.unit) !== isRatio(b.unit)) return null;
  const start = inFull(a.value, a.unit);
  const end = inFull(b.value, b.unit);
  if (isRatio(a.unit)) {
    const diff = Math.round((b.value - a.value) * 100) / 100;
    return { kind, from, to, result: diff, points: true, working: `${b.value}% − ${a.value}% = ${signed(diff)} percentage points` };
  }
  // A percentage change from a loss, or from nothing, misleads.
  if (start <= 0 || end < 0) return { kind, from, to, result: null, points: false, working: 'A percentage would mislead here, because one of the figures is zero or a loss.' };
  const result = Math.round(((end - start) / start) * 1000) / 10;
  const same = a.unit.scale === b.unit.scale;
  const show = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const working = same
    ? `(${show(b.value)} − ${show(a.value)}) ÷ ${show(a.value)} = ${signed(result)}%`
    : `(${formatValue(b.value, b.unit)} − ${formatValue(a.value, a.unit)}) ÷ ${formatValue(a.value, a.unit)} = ${signed(result)}%`;
  return { kind, from, to, result, points: false, working };
}

export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

function toPoint(fact: Fact, doc: Doc): Point {
  return { period: fact.period!, name: periodName(fact.period!, doc.yearEnd), when: inPeriod(fact.period!, doc.yearEnd), dates: periodDates(fact.period!), fact };
}

const evidenceFor = (fact: Fact, doc: Doc): Evidence => ({
  docId: doc.id,
  page: fact.page,
  fact,
  passage: null,
  caption: `${doc.name}, page ${fact.page}`,
});

/** Small print on the same page that changes what a figure means. */
function smallPrint(fact: Fact, doc: Doc): string[] {
  const about = terms(fact.label);
  return doc.passages
    .filter((p) => p.page === fact.page)
    .filter((p) => /\*/.test(fact.raw) || wordsIn(p).some((w) => about.includes(w)))
    .filter((p) => /^\*?\s*(exclud|excl\b)/i.test(p.text) || (/\*/.test(fact.raw) && /^\*/.test(p.text)) || (/exclude\w*\b.*\bone[- ]time/i.test(p.text) && p.text.length < 160))
    .slice(0, 2)
    .map((p) => `Printed under this table: “${p.text.replace(/^\*\s*/, '')}”`);
}

/** Looks for the same figure elsewhere, and reports it when the documents disagree. */
function crossCheck(fact: Fact, row: Row, rows: Row[], period: Period): string[] {
  if (fact.value === null) return [];
  const own = terms(fact.label).join(' ');
  // "HCLTech Services revenue" above a row called "Revenue" makes it a different, narrower figure.
  const names = companyTerms([row.doc.company, ...rows.map((r) => r.doc.company)]);
  const near = (r: Row) => withoutName(termsOf(r.facts[0]).near, names).filter((w) => !isPlain(w) && !FIGURES.has(w));
  const here = near(row);
  const narrower = (r: Row) => near(r).some((w) => !here.includes(w));
  const others = rows
    .filter((r) => r !== row && !narrower(r) && r.score > row.score - 0.3 && r.extra <= row.extra + 0.5)
    .flatMap((r) => r.facts.filter((f) => f.period?.end === period.end && f.period.span === fact.period!.span && f.value !== null).map((f) => ({ f, doc: r.doc })))
    .filter(({ f }) => f.unit.currency === fact.unit.currency && isRatio(f.unit) === isRatio(fact.unit) && f.basis !== 'standalone' && terms(f.label).join(' ') === own);
  const size = Math.abs(inFull(fact.value, fact.unit));
  const differs = others.find(({ f }) => Math.abs(Math.abs(inFull(f.value!, f.unit)) - size) > size * 0.006);
  if (!differs) return [];
  return [`${differs.doc.name}, page ${differs.f.page}, gives ${formatValue(differs.f.value!, differs.f.unit)} for “${cleanLabel(differs.f.label)}” in the same period. Check which one you need.`];
}

function scanNote(docs: Doc[], used: Fact[]): string[] {
  const scanned = docs.filter((d) => d.scanned && used.some((f) => f.docId === d.id));
  return scanned.length ? [`${scanned[0].name} was read from a scan, where a digit can be misread. Compare the figure with the page picture.`] : [];
}

/** Answers a question. One that asks for several figures gets one answer for each. */
export function ask(question: string, library: Library): Answer[] {
  if (!library.docs.length) return [none(question, 'Add a results PDF first, then ask about it.')];
  const request = readQuestion(question, library.docs);
  const own = companyTerms(library.docs.map((d) => d.company));

  const ranked = rank(question, request);
  if (ranked) return [ranked];

  const whole = answerRequest(question, request, own);
  if (whole.kind !== 'none' && whole.kind !== 'quotes') return [whole];

  const figures = request.terms.filter((t) => FIGURES.has(t));
  if (figures.length > 1) {
    const shared = request.terms.filter((t) => !FIGURES.has(t));
    const parts = figures.map((figure) => {
      // "Revenue and operating margin": the margin belongs to the profit, not to the revenue.
      const rest = shared.filter((t) => t !== 'margin' || /ebit|profit/.test(figure));
      const wantsRatio = request.wantsRatio && (rest.includes('margin') || !shared.includes('margin'));
      return answerRequest(question, { ...request, terms: [figure, ...rest], wantsRatio }, own);
    });
    if (parts.some((p) => p.kind !== 'none' && p.kind !== 'quotes')) return parts;
  }

  // "Dividends or buybacks", where only one of the two is ever mentioned.
  if (whole.kind === 'none' && figures.length === 1 && /\b(or|and)\b|,/.test(question)) {
    const unknown = unknownWords(question, request);
    const rest = request.terms.filter((t) => !unknown.some((w) => terms(w).includes(t)));
    if (unknown.length && rest.length) {
      const part = answerRequest(question, { ...request, terms: rest }, own);
      if (part.kind !== 'none') return [{ ...part, notes: [`The documents never mention ${list(unknown.map((w) => `“${w}”`))}.`, ...part.notes] }];
    }
  }
  return [whole];
}

export function answerRequest(question: string, request: Request, own: Set<string>): Answer {
  const rows = findRows(request);
  const close = rows.filter((r) => r.score > 0.45);
  const good = close.filter((r) => r.narrow.length === 0);
  // A dividend "declared" is news in a sentence. The tables only list dividends already paid.
  const news = request.terms.includes('dividend') && /declar|announc|record date|pay(ment|able|out)? ?date|payout/i.test(question);
  if (news) {
    const quotes = fromSentences(question, request, rows);
    if (quotes.kind === 'quotes') return quotes;
  }
  const figure = good.length ? fromRows(question, request, good, own) : null;
  if (figure) return figure;
  if (request.basis === 'standalone' && !request.docs.some((d) => d.facts.some((f) => f.basis === 'standalone')))
    return none(question, 'Your documents give results for the whole group only, not for the parent company alone.');
  const quotes = fromSentences(question, request, rows);
  if (quotes.kind === 'quotes' || !close.length) return quotes;
  // Rows that are narrower than the question, such as "Casino revenue" for "revenue", are
  // offered by name. They are never passed off as the answer.
  const names = [...new Set(close.slice(0, 8).map((r) => fullLabel(r.facts[0], own)))].slice(0, 3);
  return none(question, `The closest rows cover something narrower: ${list(names.map((n) => `“${n}”`))}. Ask for one of them by name.`);
}

/** Counted or measured on a day, so a year's figure is the one at the end of its last quarter. */
const AT_A_DATE = new Set(['headcount', 'attrition', 'arr', 'dso', 'roic', 'women']);
/** Money held or owed on one day. A "year ended" and a "quarter ended" column both print the same balance. */
const BALANCES = new Set(['cash', 'netcash', 'debt', 'netdebt', 'networth']);

function fromRows(question: string, asked: Request, all: Row[], own: Set<string>): Answer | null {
  const balance = asked.terms.some((t) => BALANCES.has(t));
  const found = balance ? all.map((r) => ({ ...r, facts: r.facts.map((f) => (f.period ? { ...f, period: { ...f.period, span: 'I' as const } } : f)) })) : all;
  // Compare only rows that hold the kind of period asked for, so that a half-year table
  // cannot stand in for a quarterly one.
  const atDate = asked.terms.some((t) => AT_A_DATE.has(t)) && !found.some((r) => r.facts.some((f) => f.period?.span === 'Y'));
  const request = atDate ? { ...asked, yearly: false, periods: asked.periods.map((p) => (p.span === 'Y' ? { ...p, span: 'Q' as const } : p)) } : asked;
  const span: Period['span'] = request.periods[0]?.span ?? (request.yearly ? 'Y' : 'Q');
  const fitting = found.filter((r) => r.facts.some((f) => f.period && (f.period.span === span || f.period.span === 'I')));
  const rows = fitting.length || /quarter/i.test(question) ? fitting : found.filter((r) => r.facts.some((f) => f.period));
  if (!rows.length) return null;
  const best = rows[0].score;
  const near = rows.filter((r) => r.score >= best - 0.2);
  const wide = near.filter((r) => r.extra <= near[0].extra + 0.25);
  const known = wide.flatMap((r) => r.facts).flatMap((f) => (f.period ? [f.period] : []));
  const newest = (spans: Period['span'][]) => known.filter((p) => spans.includes(p.span)).sort((a, b) => b.end - a.end)[0];

  let targets = request.periods;
  if (!targets.length) {
    const latest = request.yearly ? newest(['Y']) : (newest(['Q', 'I']) ?? (/quarter/i.test(question) ? undefined : newest(['Y', 'N', 'H'])));
    if (!latest) return null;
    targets = [request.when === 'previous' ? back(latest, 3) : latest];
  }

  if (request.trend && request.periods.length < 2) {
    const ends = [...new Set(known.filter((p) => p.span === span || (span === 'Q' && p.span === 'I')).map((p) => p.end))].sort((a, b) => a - b);
    const points = ends.flatMap((end) => {
      const found = pick(rows, { span, end });
      return found && found.fact.value !== null ? [{ ...toPoint(found.fact, found.row.doc), row: found.row }] : [];
    });
    if (points.length >= 3) {
      const last = points[points.length - 1];
      const first = points[0];
      const change = changeBetween('between', first, last);
      const label = fullLabel(last.fact, own);
      const step = span === 'Y' ? 12 : 3;
      const holes: string[] = [];
      for (let end = first.period.end + step; end < last.period.end; end += step)
        if (!points.some((p) => p.period.end === end)) holes.push(periodName({ span, end }, request.docs[0].yearEnd));
      const gap = holes.length ? [`No single clear figure was found for ${list(holes)}, so ${holes.length > 1 ? 'they are' : 'it is'} left out.`] : [];
      return {
        ...EMPTY,
        question,
        kind: 'trend',
        headline: `${label}: ${formatValue(first.fact.value!, first.fact.unit)} ${first.when}, ${formatValue(last.fact.value!, last.fact.unit)} ${last.when}`,
        label,
        unit: last.fact.unit,
        points,
        changes: change ? [change] : [],
        evidence: unique([...points].reverse().map((p) => evidenceFor(p.fact, p.row.doc))),
        notes: [...new Set([...gap, ...points.flatMap((p) => smallPrint(p.fact, p.row.doc)), ...scanNote(request.docs, points.map((p) => p.fact))])].slice(0, 3),
      };
    }
  }

  const picked = targets.map((t) => pick(rows, t) ?? pick(rows, t, false));
  const missing = targets.filter((_, i) => !picked[i]);
  if (missing.length) {
    const have = [...new Set(known.filter((p) => p.span === missing[0].span).map((p) => p.end))].sort((a, b) => a - b);
    const yearEnd = request.docs[0].yearEnd;
    const names = have.map((end) => periodName({ span: missing[0].span, end }, yearEnd));
    return none(
      question,
      `Your documents give ${cleanLabel(rows[0].facts[0].label)}${names.length ? ` for ${list(names)}` : ''}, but not for ${periodName(missing[0], yearEnd)}.`,
    );
  }

  const hits = picked.map((f) => f!);
  const unreadable = hits.find((h) => h.fact.value === null);
  if (unreadable) {
    return {
      ...none(question, `It is printed on page ${unreadable.fact.page}, but ${unreadable.row.doc.scanned ? 'the scan is not clear enough' : 'the text inside the file is too broken'} to be sure of every digit. Look at the picture of the line below.`),
      headline: 'This figure can’t be read safely.',
      evidence: [evidenceFor(unreadable.fact, unreadable.row.doc)],
    };
  }

  const points = hits.map((h) => toPoint(h.fact, h.row.doc)).sort((a, b) => a.period.end - b.period.end);
  const main = points[points.length - 1];
  const mainHit = hits.find((h) => h.fact === main.fact)!;
  const label = fullLabel(main.fact, own);
  const changes: Change[] = [];
  const used = [...points];
  const docOf = new Map(hits.map((h) => [h.fact, h.row.doc]));

  if (points.length >= 2) {
    const change = changeBetween('between', points[0], main);
    if (change) changes.push(change);
  } else {
    for (const kind of request.change) {
      const target = back(main.period, kind === 'yoy' ? 12 : 3);
      if (kind === 'qoq' && main.period.span === 'Y') continue;
      // The same printed row is the safest place for the older figure.
      const sameRow = mainHit.row.facts.find((f) => f.period?.span === main.period.span && f.period.end === target.end && f.value !== null);
      const other = sameRow ? { fact: sameRow, row: mainHit.row } : pick(rows, target);
      if (!other || other.fact.value === null) continue;
      docOf.set(other.fact, other.row.doc);
      const from = toPoint(other.fact, other.row.doc);
      const change = changeBetween(kind, from, main);
      if (change) {
        changes.push(change);
        used.push(from);
      }
    }
  }

  const notes = [
    ...used.flatMap((p) => smallPrint(p.fact, docOf.get(p.fact)!)),
    ...hits.flatMap((h) => crossCheck(h.fact, h.row, rows, h.fact.period!)),
    ...scanNote(request.docs, used.map((p) => p.fact)),
  ];
  if (isTrailing(main.fact) && !request.trailing) notes.unshift('This figure covers the last twelve months, not only the period named.');
  if (mainHit.row.part) notes.unshift(`This figure is from a table called “${cleanLabel(main.fact.context[0])}”, so it may cover only part of the company.`);
  const newestDoc = [...request.docs].sort((a, b) => (b.period?.end ?? 0) - (a.period?.end ?? 0))[0];
  if (request.when === 'latest' && !request.yearly && newestDoc?.period && main.period.end < newestDoc.period.end)
    notes.unshift(`${newestDoc.name} covers ${periodName(newestDoc.period, newestDoc.yearEnd)} but does not give this figure. This is the newest one in your documents.`);
  if (request.change.length > changes.length && points.length < 2) notes.unshift('Your documents do not hold the older figure needed for the comparison.');
  if (!main.fact.unit.currency && !main.fact.unit.scale && !/headcount|client|employee|people|staff|fresher|addition|added|store|day|count/i.test(label)) notes.push('The page does not say which unit this figure is in.');

  const value = formatValue(main.fact.value!, main.fact.unit);
  const change = changes[0];
  const headline =
    points.length >= 2
      ? `${label}: ${list(points.map((p) => `${formatValue(p.fact.value!, p.fact.unit)} ${p.when}`))}`
      : `${label}: ${value} ${main.when}`;
  return {
    ...EMPTY,
    question,
    kind: change ? 'change' : 'figure',
    headline,
    label,
    unit: main.fact.unit,
    points: used.sort((a, b) => a.period.end - b.period.end),
    changes,
    evidence: unique(used.map((p) => evidenceFor(p.fact, docOf.get(p.fact)!)).reverse()),
    notes: [...new Set(notes)],
  };
}

const list = (items: string[]) => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

function unique(evidence: Evidence[]): Evidence[] {
  const seen = new Set<string>();
  return evidence.filter((e) => {
    const key = `${e.docId}|${e.page}|${e.fact?.rowBox.y0 ?? e.passage?.id}`;
    return !seen.has(key) && seen.add(key);
  });
}

function none(question: string, reason: string): Answer {
  return { ...EMPTY, question, kind: 'none', headline: 'Your documents don’t answer this.', reason };
}

/* ---------- "Which segment grew fastest?" ---------- */

const KINDS: [RegExp, RegExp][] = [
  [/\b(segments?|business(es)?|units?|divisions?)\b/i, /segment|business unit|division/i],
  [/\b(geograph\w*|regions?|countr\w+|markets?)\b/i, /geograph|region|countr/i],
  [/\b(verticals?|industr\w+|sectors?)\b/i, /vertical|industr|sector(?![\s-]*\d)/i],
];

/** "HCLTech" or "HCLTech Services" is the sum of the rows above it, not one of them. */
function isWhole(label: string, company: string): boolean {
  const own = companyTerms([company]);
  const words = label.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  return words.filter((w) => !own.has(w) && !/^(services?|overall|group|company)$/.test(w)).length === 0;
}

function rank(question: string, request: Request): Answer | null {
  const low = /\b(smallest|lowest|slowest|least|weakest|worst)\b/i.test(question);
  if (!low && !/\b(largest|biggest|highest|fastest|most|strongest|best|top)\b/i.test(question)) return null;
  const kind = KINDS.find(([asked]) => asked.test(question));
  if (!kind) return null;
  const growth = /grow|grew|fast|slow/i.test(question);
  const profit = /\b(margin|profitab\w+)\b/i.test(question);

  const docs = [...request.docs].sort((a, b) => (b.period?.end ?? 0) - (a.period?.end ?? 0));
  for (const doc of docs) {
    const target = request.periods[0] ?? doc.period;
    if (!target) continue;
    const tables = new Map<string, Fact[]>();
    for (const f of doc.facts) {
      if (f.source !== 'table' || f.value === null || !f.period || f.basis === 'standalone') continue;
      const heads = f.context.slice(0, 4).join(' | ');
      if (!kind[1].test(heads) || /margin|roic|result|ebit/i.test(heads.split(' | ').slice(0, 2).join(' ')) !== profit || /inter-?segment revenue|external/i.test(f.context[0] ?? '')) continue;
      if (/total|eliminat|inter-?segment|unallocable|\+/i.test(f.label) || isWhole(f.label, doc.company)) continue;
      const key = `${f.page}|${f.context.slice(0, 2).join('|')}`;
      tables.set(key, [...(tables.get(key) ?? []), f]);
    }
    for (const facts of tables.values()) {
      const here = facts.filter((f) => f.period!.end === target.end && f.period!.span === target.span);
      let list: Ranked[] = [];
      let how = '';
      if (growth) {
        list = here.filter((f) => f.measure === 'yoy' && f.unit.scale === '%').map((f) => ({ label: cleanLabel(f.label), fact: f, value: f.value!, shown: `${signed(f.value!)}%` }));
        how = list[0] ? list[0].fact.column : '';
        if (list.length < 2) {
          list = here.filter((f) => f.measure === 'value' && !isRatio(f.unit)).flatMap((f) => {
            const before = facts.find((o) => o.label === f.label && o.rowBox.y0 === f.rowBox.y0 && o.measure === 'value' && o.period!.span === target.span && o.period!.end === target.end - 12);
            if (!before || before.value! <= 0) return [];
            const value = Math.round((f.value! / before.value! - 1) * 1000) / 10;
            return [{ label: cleanLabel(f.label), fact: f, value, shown: `${signed(value)}%  (${formatValue(before.value!, before.unit)} to ${formatValue(f.value!, f.unit)})` }];
          });
          how = 'growth on the same period a year before, worked out from the two figures';
        }
      } else {
        list = here.filter((f) => f.measure === 'value').map((f) => ({ label: cleanLabel(f.label), fact: f, value: f.value!, shown: formatValue(f.value!, f.unit) }));
      }
      if (list.length < 2) continue;
      list.sort((a, b) => (low ? a.value - b.value : b.value - a.value));
      return {
        ...EMPTY,
        question,
        kind: 'ranking',
        headline: `${list[0].label}: ${list[0].shown.split('  ')[0]} ${inPeriod(target, doc.yearEnd)}`,
        label: list[0].label,
        ranking: list,
        evidence: unique(list.map((r) => evidenceFor(r.fact, doc))),
        notes: [...(growth && how ? [`Sorted by ${how}.`] : []), ...scanNote(request.docs, list.map((r) => r.fact))],
      };
    }
  }
  return null;
}

/* ---------- Answers that are sentences, not figures ---------- */

const passageTerms = new WeakMap<Passage, string[]>();
const wordsIn = (p: Passage) => {
  let t = passageTerms.get(p);
  if (!t) passageTerms.set(p, (t = terms(`${p.section} . ${p.text}`)));
  return t;
};

export function searchPassages(request: Request, limit = 4): { passage: Passage; score: number; cover: number }[] {
  const all = request.docs.flatMap((d) => d.passages.map((passage) => ({ passage, doc: d })));
  const wanted = request.terms;
  if (!wanted.length || !all.length) return [];
  const df = new Map(wanted.map((w) => [w, all.filter(({ passage }) => wordsIn(passage).includes(w)).length]));
  const weight = (w: string) => Math.log(1 + (all.length - df.get(w)! + 0.5) / (df.get(w)! + 0.5));
  const total = wanted.reduce((s, w) => s + weight(w), 0);
  const average = all.reduce((s, { passage }) => s + wordsIn(passage).length, 0) / all.length;
  const newest = Math.max(...request.docs.map((d) => d.period?.end ?? 0));

  return all
    .map(({ passage, doc }) => {
      const words = wordsIn(passage);
      const hit = wanted.filter((w) => words.includes(w));
      const cover = hit.reduce((s, w) => s + weight(w), 0) / total;
      const length = 0.6 + 0.4 * (words.length / average);
      let score = (cover * 2) / (1 + length);
      // The question names a period: favour the document about it. Otherwise favour the newest.
      if (request.periods.length) {
        const named = findMentions(`${passage.section} ${passage.text}`).map((m) => resolve(m.mention, request.periods[0].span, doc.yearEnd));
        const fits = named.some((p) => p.end === request.periods[0].end) || doc.period?.end === request.periods[0].end;
        score += fits ? 0.15 : -0.35;
        const title = findMentions(passage.heading)[0]?.mention.kind;
        if (title && fits) score += (title === 'year') === (request.periods[0].span === 'Y') ? 0.08 : -0.12;
      } else {
        score -= Math.min(0.4, ((newest - (doc.period?.end ?? newest)) / 3) * 0.05);
        // A page titled "FY 2026 Highlights" is about the year, not the newest quarter.
        const title = findMentions(passage.heading)[0]?.mention.kind;
        if (title === 'year' && !request.yearly) score -= 0.12;
      }
      return { passage, score, cover };
    })
    .filter((r) => r.cover >= (wanted.length <= 2 ? 0.99 : 0.62))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Words of the question that appear nowhere in the documents. */
function unknownWords(question: string, request: Request): string[] {
  const known = new Set(request.docs.flatMap((d) => [...d.passages.flatMap(wordsIn), ...d.facts.flatMap((f) => [...termsOf(f).label, ...termsOf(f).near])]));
  const words = question.split(/\s+/).map((w) => w.replace(/[’']s\b/g, '').replace(/[^\w-]/g, ''));
  return [...new Set(words.filter((w) => terms(w).some((t) => request.terms.includes(t) && !known.has(t))))].slice(0, 3);
}

function fromSentences(question: string, request: Request, rows: Row[]): Answer {
  const known = request.docs.flatMap((d) => (d.period ? [d.period.end] : []));
  const oldest = Math.min(...request.docs.flatMap((d) => d.facts.flatMap((f) => (f.period ? [f.period.end] : []))));
  const outside = request.periods.find((p) => p.end < oldest || p.end > Math.max(...known) + 12);
  const yearEnd = request.docs[0]?.yearEnd ?? 2;
  if (outside) return none(question, `You asked about ${periodName(outside, yearEnd)}. Your documents don’t cover it.`);

  const found = searchPassages(request).filter((r) => r.score > 0.25);
  if (!found.length) {
    const unknown = unknownWords(question, request);
    return none(
      question,
      unknown.length
        ? `The documents never mention ${list(unknown.map((w) => `“${w}”`))}.`
        : rows.length
          ? 'The closest rows are not a clear match, so no figure is shown.'
          : 'No table or sentence covers all of your question. Try naming one figure, such as “net income in Q4 FY26”.',
    );
  }
  const docs = new Map(request.docs.map((d) => [d.id, d]));
  return {
    ...EMPTY,
    question,
    kind: 'quotes',
    headline: found.length === 1 ? 'The documents say this about it:' : 'The documents say this about it, closest match first:',
    passages: found.map((f) => f.passage),
    evidence: found.map(({ passage }) => ({
      docId: passage.docId,
      page: passage.page,
      fact: null,
      passage,
      caption: `${docs.get(passage.docId)!.name}, page ${passage.page}`,
    })),
  };
}
