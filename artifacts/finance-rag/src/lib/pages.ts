import type { PDFDocumentProxy } from 'pdfjs-dist';

const WIDTH = 2000;
const KEEP = 5;
const cache = new Map<string, Promise<HTMLCanvasElement>>();

/** Draws a page once and keeps it for a while, since the answer and the page view both show it. */
export function drawPage(docId: string, pdf: () => Promise<PDFDocumentProxy>, number: number): Promise<HTMLCanvasElement> {
  const key = `${docId}:${number}`;
  const found = cache.get(key);
  if (found) {
    cache.delete(key);
    cache.set(key, found);
    return found;
  }
  const work = (async () => {
    const page = await (await pdf()).getPage(number);
    const viewport = page.getViewport({ scale: WIDTH / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    page.cleanup();
    return canvas;
  })();
  work.catch(() => cache.delete(key));
  cache.set(key, work);
  while (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  return work;
}
