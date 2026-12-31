import type { Period, Span } from './types';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_NAMES = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const M =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

const monthOf = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase());
const fullYear = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
const okYear = (y: number) => y >= 1990 && y <= 2099;

/** A period as written, before we know when the company's financial year ends. */
export type Mention =
  | { kind: 'date'; month: number; day: number | null }
  | { kind: 'quarter'; quarter: number; year: number }
  | { kind: 'half'; half: number; year: number }
  | { kind: 'year'; year: number; bare: boolean };

export interface FoundMention {
  mention: Mention;
  index: number;
  length: number;
}

const PATTERNS: [RegExp, (m: RegExpExecArray) => Mention | null][] = [
  [
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[-\\s./]*${M}[-\\s.,'’]*(\\d{4}|\\d{2})\\b`, 'gi'),
    (m) => dated(m[2], m[1], m[3]),
  ],
  [
    new RegExp(`\\b${M}\\.?\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s*,\\s*(\\d{4})\\b`, 'gi'),
    (m) => dated(m[1], m[2], m[3]),
  ],
  [
    new RegExp(`\\b${M}\\.?\\s+(\\d{1,2})\\s+(\\d{4})\\b`, 'gi'),
    (m) => dated(m[1], m[2], m[3]),
  ],
  [new RegExp(`\\b${M}\\.?(?:\\s*['’-]\\s*|\\s+)(\\d{4}|\\d{2})\\b(?!\\s*,)`, 'gi'), (m) => dated(m[1], null, m[2])],
  // 30.06.2026 and 6/30/2026. Left out when the day and the month cannot be told apart.
  [/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/g, (m) => slashed(Number(m[1]), Number(m[2]), m[3])],
  [
    /\bQ([1-4])[\s\-–,']*(?:of\s+)?(?:FY|CY|fiscal(?:\s+year)?)?[\s\-–'’]*(\d{4}|\d{2})\b(?!\s?%)/gi,
    (m) => ({ kind: 'quarter', quarter: Number(m[1]), year: fullYear(m[2]) }),
  ],
  [/\b([1-4])Q[\s\-–'’]*(?:FY)?[\s'’]*(\d{4}|\d{2})\b/gi, (m) => ({ kind: 'quarter', quarter: Number(m[1]), year: fullYear(m[2]) })],
  [
    /\b(first|second|third|fourth)[\s-]quarter(?:\s+of)?(?:\s+(?:fiscal|financial)(?:\s+year)?)?\s+(?:FY\s*)?(\d{4})\b/gi,
    (m) => ({
      kind: 'quarter',
      quarter: ['first', 'second', 'third', 'fourth'].indexOf(m[1].toLowerCase()) + 1,
      year: Number(m[2]),
    }),
  ],
  [/\bH([12])[\s\-–]*(?:FY|CY)?[\s'’]*(\d{4}|\d{2})\b/gi, (m) => ({ kind: 'half', half: Number(m[1]), year: fullYear(m[2]) })],
  [
    /\b(?:FY|fiscal(?:\s+year)?|financial\s+year|full[\s-]year)[\s\-–'’]*(\d{4})\s*[-–/]\s*(\d{4}|\d{2})\b/gi,
    (m) => ({ kind: 'year', year: fullYear(m[2]), bare: false }),
  ],
  [
    /\b(?:FY|CY|fiscal(?:\s+year)?|financial\s+year|full[\s-]year)[\s\-–'’]*(\d{4}|\d{2})\b/gi,
    (m) => ({ kind: 'year', year: fullYear(m[1]), bare: false }),
  ],
  [/(?<![\d,.$₹]|\d[/.-])\b(20\d{2})\b(?![\d,.]\d|%)/g, (m) => ({ kind: 'year', year: Number(m[1]), bare: true })],
];

function dated(month: string, day: string | null, year: string): Mention | null {
  const y = fullYear(year);
  const d = day === null ? null : Number(day);
  if (!okYear(y) || (d !== null && (d < 1 || d > 31))) return null;
  return { kind: 'date', month: dateToMonth(monthOf(month), d, y), day: d };
}

function slashed(a: number, b: number, year: string): Mention | null {
  if (a > 12 && b >= 1 && b <= 12) return dated(MONTHS[b - 1], String(a), year);
  if (b > 12 && a >= 1 && a <= 12) return dated(MONTHS[a - 1], String(b), year);
  return null;
}

/** Companies that count in weeks may end a "March" quarter in early April, so early days belong to the month before. */
function dateToMonth(month: number, day: number | null, year: number): number {
  return year * 12 + month - (day !== null && day <= 10 ? 1 : 0);
}

/** Finds every period named in the text, in reading order, without counting any part of it twice. */
export function findMentions(text: string): FoundMention[] {
  const found: FoundMention[] = [];
  for (const [pattern, read] of PATTERNS) {
    pattern.lastIndex = 0;
    for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
      const start = m.index;
      const end = start + m[0].length;
      if (found.some((f) => start < f.index + f.length && end > f.index)) continue;
      const mention = read(m);
      if (mention && (mention.kind === 'date' || okYear(mention.year)))
        found.push({ mention, index: start, length: m[0].length });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

/** "30 June" or "December 31," with the year printed elsewhere. */
export function dayAndMonth(text: string): { month: number; day: number } | null {
  const a = text.match(new RegExp(`\\b(\\d{1,2})\\s*${M}\\b`, 'i'));
  if (a) return { month: monthOf(a[2]), day: Number(a[1]) };
  const b = text.match(new RegExp(`\\b${M}\\.?\\s*(\\d{1,2})\\b`, 'i'));
  return b ? { month: monthOf(b[1]), day: Number(b[2]) } : null;
}

export function joinYear(part: { month: number; day: number }, year: number): Mention {
  return { kind: 'date', month: dateToMonth(part.month, part.day, year), day: part.day };
}

/** "Q2" or "SECOND QUARTER" over a pair of years. */
export function quarterAlone(text: string): number | null {
  const m = text.trim().match(/^(?:Q([1-4])|(first|second|third|fourth)[\s-]+quarter)(?:\s+ended)?$/i);
  if (!m) return null;
  return m[1] ? Number(m[1]) : ['first', 'second', 'third', 'fourth'].indexOf(m[2].toLowerCase()) + 1;
}

/** How long a period is, from words such as "Three months ended". */
export function spanIn(text: string): Span | null {
  if (/nine\s*months|\b(36|39|40)\s*weeks|thirty-(six|nine)\s*weeks/i.test(text)) return 'N';
  if (/six\s*months|half[\s-]*year|\b(24|26|28)\s*weeks|twenty-six\s*weeks/i.test(text)) return 'H';
  if (/three\s*months|quarter|^\s*Q[1-4]\s*$|\b(12|13|14|16|17)\s*weeks|thirteen\s*weeks/i.test(text)) return 'Q';
  if (/twelve\s*months|years?\s*[-/]?\s*(ended|ending|to)|\b(52|53)\s*weeks|fifty-(two|three)\s*weeks|previous\s*\/?\s*.?ear|full[\s-]year|\bannual/i.test(text))
    return 'Y';
  if (/\bas\s+(at|on|of)\b|balance\s+sheets?|financial\s+position|assets\s+and\s+liabilities/i.test(text)) return 'I';
  return null;
}

/** Turns what was written into real months, using the month the financial year ends in. */
export function resolve(mention: Mention, span: Span | null, yearEnd: number): Period {
  if (mention.kind === 'date') return { span: span ?? 'I', end: mention.month };
  // A financial year is named after the calendar year it ends in.
  const yearEndMonth = mention.year * 12 + yearEnd;
  if (mention.kind === 'quarter') return { span: 'Q', end: yearEndMonth - (4 - mention.quarter) * 3 };
  if (mention.kind === 'half') return { span: 'H', end: yearEndMonth - (2 - mention.half) * 6 };
  return { span: span === 'I' ? 'I' : 'Y', end: yearEndMonth };
}

export function samePeriod(a: Period | null, b: Period | null): boolean {
  return !!a && !!b && a.end === b.end && a.span === b.span;
}

const monthName = (m: number) => `${MONTH_NAMES[((m % 12) + 12) % 12]} ${Math.floor(m / 12)}`;

/** The financial year a month falls in, named after the year it ends. */
export function fiscalYear(end: number, yearEnd: number): number {
  const month = ((end % 12) + 12) % 12;
  return Math.floor(end / 12) + (month > yearEnd ? 1 : 0);
}

export function periodName(p: Period, yearEnd: number): string {
  const fy = `FY${String(fiscalYear(p.end, yearEnd)).slice(-2)}`;
  const month = ((p.end % 12) + 12) % 12;
  if (p.span === 'Y') return month === yearEnd ? fy : `Year to ${monthName(p.end)}`;
  if (p.span === 'Q') {
    const back = (((yearEnd - month) % 12) + 12) % 12;
    return back % 3 === 0 ? `Q${4 - back / 3} ${fy}` : `Quarter to ${monthName(p.end)}`;
  }
  if (p.span === 'H') return `Half year to ${monthName(p.end)}`;
  if (p.span === 'N') return `Nine months to ${monthName(p.end)}`;
  return `End of ${monthName(p.end)}`;
}

/** "in Q1 FY27", but "at the end of Mar 2026". */
export const inPeriod = (p: Period, yearEnd: number) =>
  p.span === 'I' ? `at the end of ${monthName(p.end)}` : `in ${periodName(p, yearEnd)}`;

export function periodDates(p: Period): string {
  const length = { Q: 3, H: 6, N: 9, Y: 12, I: 0 }[p.span];
  if (!length) return monthName(p.end);
  const from = p.end - length + 1;
  const sameYear = Math.floor(from / 12) === Math.floor(p.end / 12);
  return `${MONTH_NAMES[((from % 12) + 12) % 12]}${sameYear ? '' : ` ${Math.floor(from / 12)}`} to ${monthName(p.end)}`;
}
