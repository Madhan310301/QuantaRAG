import { answerRequest, readQuestion, signed, type Evidence, type Library } from './answer';
import { currencyIn, formatValue, inFull, isRatio, scaleIn } from './numbers';
import { findMentions, inPeriod, periodName, resolve } from './periods';
import type { Doc, Fact, Passage, Unit } from './types';
import { companyTerms, FIGURES, terms, withoutName } from './words';

/**
 * match:     the documents give the same figure for the same thing and period.
 * differs:   the documents give another figure for it.
 * elsewhere: the number is in the documents, but it is not clear that it means this.
 * missing:   the number is nowhere in the documents.
 */
export type Status = 'match' | 'differs' | 'elsewhere' | 'missing';

export interface Claim {
  /** Where the number stands in the pasted text. */
  start: number;
  end: number;
  text: string;
  status: Status;
  reason: string;
  evidence: Evidence[];
}

interface Found {
  start: number;
  end: number;
  text: string;
  value: number;
  unit: Unit;
  /** Half of the last printed digit: "3.7 billion" can stand for anything from 3.65 to 3.75. */
  slack: number;
}

const AMOUNT =
  /(?:(US\s?\$|USD|INR|Rs\.?|[$₹€£])\s?)?(?<![\w.,])(\d{1,3}(?:,\d{2,3})*,\d{3}|\d+)(\.\d+)?(?:\s?(%|per\s?cent|percent|bps|basis points|crores?|cr\b|lakhs?|billions?|bn\b|millions?|mn\b|[BM]\b))?/gi;

function findNumbers(text: string): Found[] {
  const dates = findMentions(text);
  const out: Found[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    const start = m.index;
    const end = start + m[0].trimEnd().length;
    if (dates.some((d) => start < d.index + d.length && end > d.index)) continue;
    const [, money, whole, decimals = '', tail = ''] = m;
    // Plain small numbers are counts, list marks and dates far more often than figures.
    if (!money && !tail && !whole.includes(',') && !decimals) continue;
    if (/^(st|nd|rd|th)\b/i.test(text.slice(end))) continue;
    const word = tail.toLowerCase().replace(/\s/g, '');
    const scale = /^(%|percent)$/.test(word) ? '%' : /^(bps|basispoints)$/.test(word) ? 'bps' : scaleIn(`1 ${tail}`) || (/^cr/.test(word) ? 'crore' : '');
    const ratio = scale === '%' || scale === 'bps';
    const digits = decimals ? decimals.length - 1 : 0;
    out.push({
      start,
      end,
      text: text.slice(start, end),
      value: Number(whole.replace(/,/g, '') + decimals),
      unit: { currency: ratio ? '' : currencyIn(money ?? ''), scale },
      slack: 0.5 * 10 ** -digits * 1.02,
    });
  }
  return out;
}

const UP = /\b(up|grew|grow(s|n|ing|th)?|rose|ris(e|es|ing)|increas\w+|higher|gain\w*|jump\w*|improv\w+|climb\w*)\b/i;
const DOWN = /\b(down|fell|fall(s|en|ing)?|declin\w+|decreas\w+|lower|drop\w*|slip\w*|shrank|reduc\w+)\b/i;

/** The sentence around a position, and the smaller part of it that the position sits in. */
function around(text: string, start: number, end: number) {
  const breaks = [...text.matchAll(/[.!?](?=\s+[A-Z“"₹$]|\s*$)|\n/g)].map((m) => m.index + 1);
  const from = [0, ...breaks].filter((b) => b <= start).pop() ?? 0;
  const to = [...breaks, text.length].find((b) => b >= end) ?? text.length;
  const sentence = text.slice(from, to);
  const inner = [...sentence.matchAll(/[;,](?=\s)|\s(?=(?:and|while|but|compared|representing|versus|vs)\b)|[()]/gi)].map((m) => m.index);
  const a = [0, ...inner].filter((b) => b + from <= start).pop() ?? 0;
  const b = [...inner, sentence.length].find((x) => x + from >= end) ?? sentence.length;
  return { sentence, before: sentence.slice(0, start - from), clause: sentence.slice(a, b), from };
}

const fitsUnit = (f: Fact, n: Found) => {
  const ratio = n.unit.scale === '%' || n.unit.scale === 'bps';
  if (isRatio(f.unit) !== ratio) return false;
  return !n.unit.currency || !f.unit.currency || n.unit.currency === f.unit.currency;
};

/** Does the figure round to the number as it was written? */
function sameNumber(f: Fact, n: Found): boolean {
  if (f.value === null || !fitsUnit(f, n)) return false;
  const size = Math.abs(inFull(f.value, f.unit));
  const said = inFull(n.value, n.unit);
  if (Math.abs(size - said) <= inFull(n.slack, n.unit)) return true;
  // A bare "34,579" is compared with the digits on the page.
  return !n.unit.scale && Math.abs(Math.abs(f.value) - n.value) <= n.slack * 0.01;
}

/**
 * Compares every figure in a text with the documents. `about` is the question the text answers,
 * when there is one. It settles what a sentence such as "That is a growth of 25%" is about.
 */
export function checkText(text: string, library: Library, about = ''): Claim[] {
  if (!library.docs.length) return [];
  const docs = new Map(library.docs.map((d) => [d.id, d]));
  const own = companyTerms(library.docs.map((d) => d.company));
  let lastPeriod = '';
  let lastTopic: string[] = [];

  return findNumbers(text).map((n) => {
    const { sentence, before, clause } = around(text, n.start, n.end);
    const isGrowth = n.unit.scale === '%' && (UP.test(clause) || DOWN.test(clause) || /\b(yoy|qoq|year[- ]on[- ]year|growth)\b/i.test(clause)) && !/margin|share|rate\b/i.test(clause);

    // What is the number about? The words beside it, or else the last figure named before it.
    const figures = (t: string) => withoutName(terms(t), own).filter((w) => FIGURES.has(w));
    const near = figures(clause);
    const earlier = figures(before);
    let topic = near.length ? [near[near.length - 1]] : earlier.slice(-1);
    if (!topic.length && !figures(sentence).length && /^\W*(that|this|it)\s+(is|was|grew|rose|fell|represents?|means|marks|compares|equals)\b/i.test(sentence)) topic = lastTopic;
    if (!topic.length && about) topic = figures(about).slice(0, 1);
    if (topic.length) lastTopic = topic;
    const extra = withoutName(terms(clause), own).filter((w) => !FIGURES.has(w) && known(library, w));
    const margin = /margin/i.test(clause) ? ['margin'] : [];

    const mention = (t: string) => findMentions(t).map((m) => t.slice(m.index, m.index + m.length));
    const here = mention(clause)[0] ?? mention(before).pop() ?? mention(sentence)[0] ?? '';
    const when = here || lastPeriod || (mention(about)[0] ?? '');
    if (here) lastPeriod = here;

    const base = { start: n.start, end: n.end, text: n.text };
    if (topic.length) {
      const question = `${topic.join(' ')} ${when}${/\bstandalone\b/i.test(sentence) ? ' standalone' : ''}`;
      const request = readQuestion(question, library.docs);
      const narrower = [...topic, ...margin, ...extra.filter((w) => w !== 'margin' && !/constant|currency/.test(w))];
      const kind: 'yoy' | 'qoq' = /\bqoq\b|quarter[- ]on|sequential|previous quarter/i.test(clause) ? 'qoq' : 'yoy';
      const ask = (list: string[]) =>
        answerRequest(question, { ...request, terms: list, currency: n.unit.currency, wantsRatio: !isGrowth && (n.unit.scale === '%' || margin.length > 0), change: isGrowth ? [kind] : [] }, own);
      let answer = ask(narrower);
      if (answer.kind === 'none' || answer.kind === 'quotes') answer = ask([...topic, ...margin]);

      if (isGrowth && !/constant currency|\bcc\b/i.test(clause) && answer.changes[0] && answer.changes[0].result !== null) {
        const change = answer.changes[0];
        const said = DOWN.test(clause) && !UP.test(clause) ? -n.value : n.value;
        const right = Math.abs(change.result! - said) <= n.slack + 0.06;
        return {
          ...base,
          status: right ? 'match' : 'differs',
          reason: `${answer.label} went from ${formatValue(change.from.fact.value!, change.from.fact.unit)} ${change.from.when} to ${formatValue(change.to.fact.value!, change.to.fact.unit)} ${change.to.when}. That is ${signed(change.result!)}%.`,
          evidence: answer.evidence,
        };
      }

      const fact = !isGrowth && (answer.kind === 'figure' || answer.kind === 'change') ? answer.points[answer.points.length - 1].fact : null;
      if (fact && fitsUnit(fact, n)) {
        const doc = docs.get(fact.docId)!;
        const said = `${answer.label}: ${formatValue(fact.value!, fact.unit)} ${inPeriod(fact.period!, doc.yearEnd)}`;
        if (sameNumber(fact, n)) return { ...base, status: 'match', reason: `${said}.`, evidence: answer.evidence };
        const other = findElsewhere(n, library.docs, topic);
        const print = topic.length ? findQuote(n, library.docs, topic) : null;
        // The same name can carry two figures, such as profit with and without a one-time cost.
        const twin = other && other.fact.period?.end === fact.period!.end && other.fact.period.span === fact.period!.span && onTopicFact(other.fact, topic);
        if (twin) {
          return {
            ...base,
            status: 'match',
            reason: `Printed as “${other.fact.label}” ${inPeriod(other.fact.period!, other.doc.yearEnd)}. Another page gives ${formatValue(fact.value!, fact.unit)}, so check which one is meant.`,
            evidence: [toEvidence(other.fact, other.doc), ...answer.evidence],
          };
        }
        if (print && !(other && onTopicFact(other.fact, topic))) {
          return {
            ...base,
            status: 'elsewhere',
            reason: `The main table says ${said}. But the documents also say: “${print.p.text}”`,
            evidence: [quoteEvidence(print), ...answer.evidence],
          };
        }
        return {
          ...base,
          status: 'differs',
          reason: `The documents say ${said}.${other ? ` The number ${n.text} belongs to ${describe(other.fact, other.doc)}.` : ''}`,
          evidence: other ? [...answer.evidence, toEvidence(other.fact, other.doc)] : answer.evidence,
        };
      }
    }

    const quote = findQuote(n, library.docs, topic);
    if (quote) {
      const asked = findMentions(when)[0]?.mention;
      const about = findMentions(`${quote.p.heading} ${quote.p.section} ${quote.p.text}`).map((m) => resolve(m.mention, null, quote.d.yearEnd));
      const target = asked ? resolve(asked, 'Q', quote.d.yearEnd) : null;
      const sure = topic.length > 0 && target !== null && about.some((p) => p.end === target.end && p.span === target.span);
      return {
        ...base,
        status: sure ? 'match' : 'elsewhere',
        reason: sure ? `The documents say: “${quote.p.text}”` : `The documents use this number here: “${quote.p.text}” Check that it means the same thing.`,
        evidence: [quoteEvidence(quote)],
      };
    }
    const other = findElsewhere(n, library.docs, topic);
    if (other) {
      const asked = findMentions(when)[0]?.mention;
      const target = asked ? resolve(asked, 'Q', other.doc.yearEnd) : null;
      // The right kind of figure from the wrong period: the commonest mistake in copied numbers.
      if (target && onTopicFact(other.fact, topic) && other.fact.period!.end !== target.end) {
        return {
          ...base,
          status: 'differs',
          reason: `This is ${describe(other.fact, other.doc)}, not ${periodName(target, other.doc.yearEnd)}.`,
          evidence: [toEvidence(other.fact, other.doc)],
        };
      }
      return {
        ...base,
        status: 'elsewhere',
        reason: `The documents print this number for ${describe(other.fact, other.doc)}. Check that it means the same thing.`,
        evidence: [toEvidence(other.fact, other.doc)],
      };
    }
    return { ...base, status: 'missing', reason: 'This number is not in your documents.', evidence: [] };
  });
}

const vocabulary = new WeakMap<Doc, Set<string>>();
function known(library: Library, word: string): boolean {
  return library.docs.some((d) => {
    let words = vocabulary.get(d);
    if (!words) {
      words = new Set(d.facts.flatMap((f) => withoutName([...terms(f.label), ...terms(f.context[0] ?? '')], companyTerms([d.company]))));
      vocabulary.set(d, words);
    }
    return words.has(word);
  });
}

const onTopicFact = (f: Fact, topic: string[]) => [...terms(f.label), ...terms(f.context[0] ?? '')].some((w) => topic.includes(w));

interface Quote {
  p: Passage;
  d: Doc;
}

/** A sentence that prints the number, about the same topic when there is one. */
function findQuote(n: Found, docs: Doc[], topic: string[]): Quote | null {
  const same = (m: Found) => m.value === n.value && m.unit.scale === n.unit.scale && (!m.unit.currency || !n.unit.currency || m.unit.currency === n.unit.currency);
  for (const d of docs)
    for (const p of d.passages)
      if ((!topic.length || topic.some((t) => terms(`${p.section} ${p.text}`).includes(t))) && findNumbers(p.text).some(same)) return { p, d };
  return null;
}

const quoteEvidence = ({ p, d }: Quote): Evidence => ({ docId: d.id, page: p.page, fact: null, passage: p, caption: `${d.name}, page ${p.page}` });

function findElsewhere(n: Found, docs: Doc[], topic: string[]): { fact: Fact; doc: Doc } | null {
  // Short numbers such as "12%" turn up by chance, so they prove nothing.
  if (String(n.value).replace(/\D/g, '').length < 3) return null;
  const hits = docs.flatMap((doc) => doc.facts.filter((f) => f.period && sameNumber(f, n)).map((fact) => ({ fact, doc })));
  const onTopic = hits.filter(({ fact }) => onTopicFact(fact, topic));
  return (onTopic.length ? onTopic : hits)[0] ?? null;
}

const describe = (f: Fact, doc: Doc) => `“${f.label.replace(/[*#]/g, '').trim()}” ${inPeriod(f.period!, doc.yearEnd)} (page ${f.page})`;

const toEvidence = (fact: Fact, doc: Doc): Evidence => ({ docId: doc.id, page: fact.page, fact, passage: null, caption: `${doc.name}, page ${fact.page}` });
