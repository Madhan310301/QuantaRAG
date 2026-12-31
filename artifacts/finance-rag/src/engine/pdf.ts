import type { PDFDocumentProxy } from 'pdfjs-dist';
import { toLines } from './layout';
import type { Page, RawItem } from './types';

/** Reads the text of every page, keeping where each piece sits on the page. */
export async function readPages(
  pdf: PDFDocumentProxy,
  onPage?: (done: number, total: number) => void,
): Promise<Page[]> {
  const pages: Page[] = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const view = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items: RawItem[] = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const [a, b, c, d, e, f] = item.transform as number[];
      // Text set sideways (chart axes, margins) would only confuse the rows.
      if (Math.abs(b) > Math.abs(a) * 0.2) continue;
      const size = Math.hypot(c, d) || item.height;
      const [x, y] = view.convertToViewportPoint(e, f);
      items.push({ text: item.str, x0: x, x1: x + item.width, y0: y - size, y1: y });
    }
    pages.push({ number, width: view.width, height: view.height, lines: toLines(items) });
    page.cleanup();
    onPage?.(number, pdf.numPages);
  }
  return pages;
}

/** Scanned files say so in their details, because the program that read the scan signs its name. */
export async function looksScanned(pdf: PDFDocumentProxy): Promise<boolean> {
  const { info } = await pdf.getMetadata();
  const made = Object.values(info as Record<string, unknown>).filter((v) => typeof v === 'string');
  return /paper capture|ocr|scan|tesseract|abbyy|finereader|readiris/i.test(made.join(' '));
}
