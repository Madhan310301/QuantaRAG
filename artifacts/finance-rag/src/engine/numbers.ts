import type { Unit } from './types';

export interface ParsedNumber {
  value: number;
  currency: string;
  scale: string;
}

const CURRENCY: [RegExp, string][] = [
  [/US\s?\$|USD|\$|\bdollars?\b/i, '$'],
  [/₹|\bINR\b|\bRs\.?(?=\s|\d|$)|\bRupees?\b/i, '₹'],
  [/€|\bEUR\b/i, '€'],
  [/£|\bGBP\b/i, '£'],
];

export function currencyIn(text: string): string {
  return CURRENCY.find(([pattern]) => pattern.test(text))?.[1] ?? '';
}

export function scaleIn(text: string): string {
  if (/crores?\b|\bcrs?\b/i.test(text)) return 'crore';
  if (/la(kh|c)s?\b/i.test(text)) return 'lakh';
  if (/billions?\b|\d\s?bn\b|\$\s?B\b|\(\$B\)|\dB\b/i.test(text)) return 'billion';
  if (/millions?\b|\d\s?mn\b|\bMn\b|[$€£]\s?M\b|\dM\b/i.test(text)) return 'million';
  if (/thousands?\b|\b000s?\b|['’]000/i.test(text)) return 'thousand';
  return '';
}

const NUMBER =
  /^(down|up)?\s*(?:US|Rs\.?|INR|USD)?\s*[$₹€£]?\s*(\()?\s*[$₹€£]?\s*([-−–]?)\s*[$₹€£]?\s*(\d{1,3}(?:,\d{2,3})*,\d{3}|\d+)(\.\d+)?\s*(\))?\s*(%|bps|ppts?|pp|x|bn|mn|billion|million|crores?|cr|lakhs?|[BM])?\s*(\))?\s*(?:\/-)?[*^#†‡§]*$/i;

/** Reads a whole cell as one number. Returns null when any part of it is not clear. */
export function parseNumber(text: string): ParsedNumber | null {
  const m = text.trim().match(NUMBER);
  if (!m) return null;
  const digits = m[4].replace(/,/g, '');
  let value = Number(digits + (m[5] ?? ''));
  if (!Number.isFinite(value)) return null;
  const closed = Boolean(m[6] || m[8]);
  // An opening bracket with no closing one means part of the number is missing.
  if (Boolean(m[2]) !== closed) return null;
  if (m[2] || m[3] || /down/i.test(m[1] ?? '')) value = -value;
  const suffix = (m[7] ?? '').toLowerCase();
  const scale =
    suffix === '%'
      ? '%'
      : suffix === 'bps'
        ? 'bps'
        : /^pp/.test(suffix)
          ? 'points'
          : /^(b|bn|billion)$/.test(suffix)
            ? 'billion'
            : /^(m|mn|million)$/.test(suffix)
              ? 'million'
              : /^cr/.test(suffix)
                ? 'crore'
                : /^lakh/.test(suffix)
                  ? 'lakh'
                  : '';
  return { value, currency: currencyIn(text), scale };
}

export const isNil = (text: string) => /^[-–—−]+$/.test(text.trim());
export const isCurrencyMark = (text: string) => /^(US)?[$₹€£%]$/i.test(text.trim());

const SIZE: Record<string, number> = {
  thousand: 1e3,
  lakh: 1e5,
  million: 1e6,
  crore: 1e7,
  billion: 1e9,
};

/** The full amount, so that ₹1,301 billion and ₹130,144 crore can be compared. */
export function inFull(value: number, unit: Unit): number {
  return value * (SIZE[unit.scale] ?? 1);
}

export function isRatio(unit: Unit): boolean {
  return unit.scale === '%' || unit.scale === 'bps' || unit.scale === 'points';
}

export function formatValue(value: number, unit: Unit): string {
  const places =
    unit.scale === '%' || unit.scale === 'per share' || (unit.scale === 'billion' && Math.abs(value) < 100)
      ? 2
      : Number.isInteger(value)
        ? 0
        : 2;
  const digits = Math.abs(value)
    .toLocaleString('en-US', { maximumFractionDigits: places })
    .replace(/^-/, '');
  const sign = value < 0 ? '−' : '';
  if (unit.scale === '%') return `${sign}${digits}%`;
  if (unit.scale === 'bps') return `${sign}${digits} bps`;
  if (unit.scale === 'points') return `${sign}${digits} points`;
  const tail = unit.scale && unit.scale !== 'per share' ? ` ${unit.scale}` : '';
  return `${sign}${unit.currency}${digits}${tail}${unit.scale === 'per share' ? ' per share' : ''}`;
}
