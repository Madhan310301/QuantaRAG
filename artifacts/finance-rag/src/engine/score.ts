import type { Answer } from './answer';
import { inFull } from './numbers';

/** One question with its answer, taken from the PDF by hand. */
export interface Check {
  ask: string;
  value?: number | number[];
  change?: number;
  top?: string;
  trend?: number[];
  quote?: string;
  refuse?: boolean;
  page?: number;
}

/** "wrong" is the one that matters: a confident answer that is not true. */
export type Verdict = 'right' | 'refused' | 'wrong';

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(Math.abs(b) * 0.0011, 0.0001);

export function judge(check: Check, answers: Answer[]): Verdict {
  const a = answers[0];
  if (check.refuse) return a.kind === 'none' ? 'right' : 'wrong';
  if (a.kind === 'none') return 'refused';
  if (check.quote) return a.passages.slice(0, 3).some((p) => p.text.includes(check.quote!)) ? 'right' : 'wrong';
  if (a.kind === 'quotes') return 'refused';
  if (check.top) return a.ranking[0]?.label === check.top ? 'right' : 'wrong';
  if (check.trend) return a.kind === 'trend' && a.points.length === check.trend.length && a.points.every((p, i) => close(p.fact.value!, check.trend![i])) ? 'right' : 'wrong';
  if (check.change !== undefined) return a.changes.some((c) => c.result !== null && Math.abs(c.result - check.change!) < 0.06) ? 'right' : 'wrong';
  const fact = a.points[a.points.length - 1]?.fact;
  if (!fact || fact.value === null) return 'wrong';
  const found = [fact.value, inFull(fact.value, fact.unit)];
  const right = [check.value!].flat().some((v) => found.some((f) => close(Math.abs(f), v)));
  return right && (!check.page || a.evidence.some((e) => e.page === check.page)) ? 'right' : 'wrong';
}
