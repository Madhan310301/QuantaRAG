import fs from 'node:fs';
import path from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { buildDoc } from '../src/engine/document';
import { looksScanned, readPages } from '../src/engine/pdf';
import type { Doc } from '../src/engine/types';

const assets = path.resolve(import.meta.dirname, '../samples');

export async function load(file: string): Promise<Doc> {
  const pdf = (await getDocument({ data: new Uint8Array(fs.readFileSync(file)), verbosity: 0 }).promise) as unknown as PDFDocumentProxy;
  const name = path.basename(file);
  return buildDoc(name, name, await readPages(pdf), await looksScanned(pdf));
}

/** The three PDFs of Tarnavel Systems, a made-up company. */
export const loadSamples = () => Promise.all(fs.readdirSync(assets).filter((f) => f.endsWith('.pdf')).map((f) => load(path.join(assets, f))));
