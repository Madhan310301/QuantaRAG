import type { PDFDocumentProxy } from 'pdfjs-dist';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { buildDoc } from '@/engine/document';
import { looksScanned, readPages } from '@/engine/pdf';
import type { Doc } from '@/engine/types';
import sampleQ1FY26 from '../../samples/tarnavel-q1-fy26-investor-release.pdf?url';
import sampleQ4FY26 from '../../samples/tarnavel-q4-fy26-investor-release.pdf?url';
import sampleQ1FY27 from '../../samples/tarnavel-q1-fy27-results-filing.pdf?url';
import { explainPdfError, openPdf } from './pdfjs';
import { fingerprint, isCurrent, loadAll, remove, save } from './store';

/** Tarnavel Systems does not exist. samples/make_samples.py makes its PDFs. */
const SAMPLES = [
  { name: 'Tarnavel Q1 FY27 results filing (sample).pdf', url: sampleQ1FY27 },
  { name: 'Tarnavel Q4 FY26 investor release (sample).pdf', url: sampleQ4FY26 },
  { name: 'Tarnavel Q1 FY26 investor release (sample).pdf', url: sampleQ1FY26 },
];

const LARGEST = 60 * 1024 * 1024;

export interface Job {
  key: string;
  name: string;
  done: number;
  total: number;
  error: string;
}

interface LibraryState {
  ready: boolean;
  docs: Doc[];
  jobs: Job[];
  /** False when the browser will not keep files, as in a private window. */
  keeps: boolean;
  add: (files: { name: string; read: () => Promise<Uint8Array> }[]) => Promise<void>;
  addSamples: () => Promise<void>;
  removeDoc: (id: string) => void;
  dismiss: (key: string) => void;
  pdf: (id: string) => Promise<PDFDocumentProxy>;
}

const Context = createContext<LibraryState | null>(null);

export function useLibrary(): LibraryState {
  const state = useContext(Context);
  if (!state) throw new Error('useLibrary needs LibraryProvider');
  return state;
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [keeps, setKeeps] = useState(true);
  const files = useRef(new Map<string, Uint8Array>());
  const opened = useRef(new Map<string, Promise<PDFDocumentProxy>>());

  const show = useCallback((doc: Doc) => {
    setDocs((all) => [...all.filter((d) => d.id !== doc.id), doc].sort((a, b) => (b.period?.end ?? 0) - (a.period?.end ?? 0)));
  }, []);

  const read = useCallback(
    async (key: string, name: string, bytes: Uint8Array) => {
      const step = (change: Partial<Job>) => setJobs((all) => all.map((j) => (j.key === key ? { ...j, ...change } : j)));
      const id = await fingerprint(bytes);
      const pdf = await openPdf(bytes);
      const pages = await readPages(pdf, (done, total) => step({ done, total }));
      if (!pages.some((p) => p.lines.length > 3))
        throw new Error('This PDF holds only pictures of pages, with no text to read. Use the text version from the company or the stock exchange.');
      const doc = buildDoc(id, name, pages, await looksScanned(pdf));
      files.current.set(id, bytes);
      opened.current.set(id, Promise.resolve(pdf));
      show(doc);
      await save({ id, name, added: Date.now(), bytes, doc }).catch(() => setKeeps(false));
    },
    [show],
  );

  const add = useCallback<LibraryState['add']>(
    async (list) => {
      const fresh = list.map((f) => ({ ...f, key: `${f.name}:${Math.random()}` }));
      setJobs((all) => [...all.filter((j) => !j.error), ...fresh.map((f) => ({ key: f.key, name: f.name, done: 0, total: 0, error: '' }))]);
      for (const file of fresh) {
        try {
          if (!/\.pdf$/i.test(file.name)) throw new Error('Only PDF files can be added.');
          const bytes = await file.read();
          if (bytes.length > LARGEST) throw new Error('This file is larger than 60 MB. Add a smaller one.');
          await read(file.key, file.name, bytes);
          setJobs((all) => all.filter((j) => j.key !== file.key));
        } catch (error) {
          setJobs((all) => all.map((j) => (j.key === file.key ? { ...j, error: explainPdfError(error) } : j)));
        }
      }
    },
    [read],
  );

  const addSamples = useCallback(
    () =>
      add(
        SAMPLES.map(({ name, url }) => ({
          name,
          read: async () => {
            const res = await fetch(url);
            if (!res.ok) throw new Error('The sample file could not be downloaded. Check your connection and try again.');
            return new Uint8Array(await res.arrayBuffer());
          },
        })),
      ),
    [add],
  );

  useEffect(() => {
    let live = true;
    loadAll()
      .then(async (saved) => {
        for (const item of saved) {
          if (!live) return;
          files.current.set(item.id, item.bytes);
          if (isCurrent(item)) show(item.doc);
          else await read('', item.name, item.bytes).catch(() => remove(item.id));
        }
      })
      .catch(() => setKeeps(false))
      .finally(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [read, show]);

  const pdf = useCallback((id: string) => {
    let doc = opened.current.get(id);
    if (!doc) {
      const bytes = files.current.get(id);
      doc = bytes ? openPdf(bytes) : Promise.reject(new Error('This document is no longer here.'));
      opened.current.set(id, doc);
    }
    return doc;
  }, []);

  const removeDoc = useCallback((id: string) => {
    setDocs((all) => all.filter((d) => d.id !== id));
    files.current.delete(id);
    opened.current.delete(id);
    void remove(id).catch(() => {});
  }, []);

  const dismiss = useCallback((key: string) => setJobs((all) => all.filter((j) => j.key !== key)), []);

  const value = useMemo(
    () => ({ ready, docs, jobs, keeps, add, addSamples, removeDoc, dismiss, pdf }),
    [ready, docs, jobs, keeps, add, addSamples, removeDoc, dismiss, pdf],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
