import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy } from 'pdfjs-dist';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const helpers = `${import.meta.env.BASE_URL}pdfjs/`;

export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  return pdfjs.getDocument({
    // PDF.js takes over the memory it is given, so it gets a copy.
    data: bytes.slice(),
    wasmUrl: `${helpers}wasm/`,
    cMapUrl: `${helpers}cmaps/`,
    standardFontDataUrl: `${helpers}standard_fonts/`,
    verbosity: 0,
  }).promise as unknown as Promise<PDFDocumentProxy>;
}

/** Turns a PDF.js fault into something a person can act on. */
export function explainPdfError(error: unknown): string {
  const name = (error as { name?: string })?.name;
  if (name === 'PasswordException') return 'This PDF is locked with a password. Save a copy without the password and add that.';
  if (name === 'InvalidPDFException') return 'This file is not a working PDF. Download it again and retry.';
  return error instanceof Error ? error.message : 'This PDF could not be opened.';
}
