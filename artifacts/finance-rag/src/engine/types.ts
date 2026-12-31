/** A rectangle on a page, in PDF points, measured from the top left. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A run of text with no wide gap inside it: one table cell, or one stretch of a sentence. */
export interface Cell extends Box {
  text: string;
}

export interface Line extends Box {
  cells: Cell[];
  text: string;
}

export interface Page {
  number: number;
  width: number;
  height: number;
  lines: Line[];
}

export interface RawItem extends Box {
  text: string;
}

/** Q: a quarter. H: half year. N: nine months. Y: a year. I: a single date, as in a balance sheet. */
export type Span = 'Q' | 'H' | 'N' | 'Y' | 'I';

export interface Period {
  span: Span;
  /** The last month of the period, counted as year * 12 + month (January is 0). */
  end: number;
}

/** What a column holds. Only "value" columns are used for sums and trends. */
export type Measure = 'value' | 'yoy' | 'qoq' | 'share' | 'other';

export interface Unit {
  /** "₹", "$" and so on, or "" when the page does not say. */
  currency: string;
  /** "crore", "million", "%", "bps", "per share", "" ... */
  scale: string;
}

/** One number from the document, with everything needed to explain and find it again. */
export interface Fact {
  id: string;
  docId: string;
  page: number;
  /** The words at the start of the row, exactly as printed. */
  label: string;
  /** Headings above the row, nearest first. */
  context: string[];
  /** True when the nearest heading is only the last plain line above, set level with this row. */
  loose: boolean;
  period: Period | null;
  measure: Measure;
  column: string;
  /** The number, or null if it is printed but cannot be read safely. */
  value: number | null;
  /** The number exactly as printed. */
  raw: string;
  unit: Unit;
  /** Some companies print results twice: for the whole group, and for the parent company alone. */
  basis: 'consolidated' | 'standalone' | null;
  source: 'table' | 'chart';
  box: Box;
  rowBox: Box;
}

export interface Passage {
  id: string;
  docId: string;
  page: number;
  /** The title of the page, which often says which period it is about. */
  heading: string;
  /** The short title above a list, such as "FY27 Guidance". */
  section: string;
  text: string;
  box: Box;
}

export interface Doc {
  id: string;
  name: string;
  company: string;
  /** The newest quarter or year the document reports. */
  period: Period | null;
  /** The month the company's financial year ends in (0 is January). */
  yearEnd: number;
  /** True when the text was read from a scan, where a digit can be misread. */
  scanned: boolean;
  pages: Page[];
  facts: Fact[];
  passages: Passage[];
}
