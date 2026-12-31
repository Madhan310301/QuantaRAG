import { useEffect, useRef, useState } from 'react';
import type { Evidence } from '@/engine/answer';
import type { Box, Doc } from '@/engine/types';
import { useLibrary } from '@/lib/library';
import { drawPage } from '@/lib/pages';

const place = (box: Box, page: { width: number; height: number }, pad: number) => ({
  left: `${((box.x0 - pad) / page.width) * 100}%`,
  top: `${((box.y0 - pad * 0.6) / page.height) * 100}%`,
  width: `${((box.x1 - box.x0 + pad * 2) / page.width) * 100}%`,
  height: `${((box.y1 - box.y0 + pad * 1.5) / page.height) * 100}%`,
});

/** The real page, with a highlighter stroke over the figure being shown. */
export function PageView({ focus, onClose }: { focus: Evidence; onClose?: () => void }) {
  const { docs, pdf } = useLibrary();
  const doc = docs.find((d) => d.id === focus.docId);
  if (!doc) return null;
  // The key starts a fresh view, on the right page, each time another figure is chosen.
  return <Reader key={`${focus.docId}:${focus.page}:${focus.fact?.id ?? focus.passage?.id}`} doc={doc} focus={focus} pdf={() => pdf(doc.id)} onClose={onClose} />;
}

function Reader({ doc, focus, pdf, onClose }: { doc: Doc; focus: Evidence; pdf: () => ReturnType<ReturnType<typeof useLibrary>['pdf']>; onClose?: () => void }) {
  const [number, setNumber] = useState(focus.page);
  const [large, setLarge] = useState(() => window.matchMedia('(max-width: 40rem)').matches);
  const [state, setState] = useState<'drawing' | 'ready' | 'failed'>('drawing');
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const page = doc.pages[number - 1];

  useEffect(() => {
    let live = true;
    setState('drawing');
    drawPage(doc.id, pdf, number)
      .then((drawn) => {
        const target = canvas.current;
        if (!live || !target) return;
        target.width = drawn.width;
        target.height = drawn.height;
        target.getContext('2d')!.drawImage(drawn, 0, 0);
        setState('ready');
      })
      .catch(() => live && setState('failed'));
    return () => {
      live = false;
    };
    // The opener is stable for one document.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id, number]);

  // Bring the figure to the middle of the frame, without moving the rest of the screen.
  useEffect(() => {
    const box = mark.current;
    const view = frame.current;
    if (!box || !view) return;
    view.scrollTop = box.offsetTop - view.clientHeight / 2 + box.offsetHeight / 2;
    view.scrollLeft = box.offsetLeft - view.clientWidth / 2 + box.offsetWidth / 2;
  }, [number, large]);

  const here = number === focus.page;
  const row = focus.fact?.rowBox ?? focus.passage?.box;
  const pad = page.width / 200;

  return (
    <section className="reader" aria-label="Page from the document">
      <header className="reader-bar">
        <p className="reader-name" title={doc.name}>
          {doc.name}
        </p>
        <div className="reader-tools">
          <button type="button" className="quiet" onClick={() => setNumber((n) => n - 1)} disabled={number <= 1} aria-label="Previous page">
            ‹
          </button>
          <span className="figures">
            Page {number} of {doc.pages.length}
          </span>
          <button type="button" className="quiet" onClick={() => setNumber((n) => n + 1)} disabled={number >= doc.pages.length} aria-label="Next page">
            ›
          </button>
          <button type="button" className="quiet" aria-pressed={large} onClick={() => setLarge((v) => !v)}>
            {large ? 'Fit page' : 'Enlarge'}
          </button>
          {onClose && (
            <button type="button" className="quiet reader-close" onClick={onClose}>
              Close
            </button>
          )}
        </div>
      </header>
      <div className="reader-frame" ref={frame} tabIndex={0} aria-label={`Page ${number} of ${doc.name}`}>
        <div className="sheet" style={{ width: large ? '190%' : '100%', aspectRatio: `${page.width} / ${page.height}` }}>
          <canvas ref={canvas} aria-hidden="true" />
          {here && row && <div ref={mark} className={focus.fact?.source === 'chart' ? 'mark-place' : focus.fact ? 'mark mark-row' : 'mark mark-text'} style={place(row, page, pad)} />}
          {here && focus.fact && <div className={focus.fact.source === 'chart' ? 'mark-ring' : 'mark mark-figure'} style={place(focus.fact.box, page, pad)} />}
          {state === 'drawing' && <p className="sheet-note">Opening the page…</p>}
          {state === 'failed' && <p className="sheet-note">This page could not be drawn. The text was still read from it.</p>}
        </div>
      </div>
      {!here && (
        <button type="button" className="reader-back" onClick={() => setNumber(focus.page)}>
          Back to the marked line on page {focus.page}
        </button>
      )}
    </section>
  );
}

/** A strip cut out of the page around one line. */
export function Clipping({ evidence, active, onOpen }: { evidence: Evidence; active: boolean; onOpen: () => void }) {
  const { docs, pdf } = useLibrary();
  const doc = docs.find((d) => d.id === evidence.docId);
  const page = doc?.pages[evidence.page - 1];
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = evidence.fact?.rowBox ?? evidence.passage?.box;
  const id = evidence.fact?.id ?? evidence.passage?.id;
  const [failed, setFailed] = useState(false);

  let cut: Box | null = null;
  if (page && box) {
    const line = evidence.fact ? evidence.fact.box.y1 - evidence.fact.box.y0 : 9;
    const [x0, x1] = [Math.max(0, box.x0 - 10), Math.min(page.width, box.x1 + 10)];
    // On a phone the whole row would be too small to read, so keep to the part with the figure.
    const near = evidence.fact && window.matchMedia('(max-width: 40rem)').matches ? page.width * 0.36 : 0;
    const left = near ? Math.max(x0, Math.min(evidence.fact!.box.x1 - near * 0.6, x1 - near)) : x0;
    cut = { x0: left, x1: near ? Math.min(x1, left + near) : x1, y0: Math.max(0, box.y0 - line * 0.9), y1: Math.min(page.height, box.y1 + line * 0.9) };
  }

  useEffect(() => {
    if (!doc || !page || !cut) return;
    let live = true;
    drawPage(doc.id, () => pdf(doc.id), evidence.page)
      .then((drawn) => {
        const target = canvas.current;
        if (!live || !target || !cut) return;
        const k = drawn.width / page.width;
        target.width = Math.round((cut.x1 - cut.x0) * k);
        target.height = Math.round((cut.y1 - cut.y0) * k);
        target.getContext('2d')!.drawImage(drawn, cut.x0 * k, cut.y0 * k, target.width, target.height, 0, 0, target.width, target.height);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
    // The cut follows from the evidence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.id, id]);

  if (!doc || !page || !cut || !box) return null;
  const size = { width: cut.x1 - cut.x0, height: cut.y1 - cut.y0 };
  const shift = (b: Box): Box => ({ x0: b.x0 - cut!.x0, x1: b.x1 - cut!.x0, y0: b.y0 - cut!.y0, y1: b.y1 - cut!.y0 });
  return (
    <button type="button" className="clipping" aria-pressed={active} onClick={onOpen}>
      {!failed && (
        <span className="clipping-paper" style={{ aspectRatio: `${size.width} / ${size.height}` }}>
          <canvas ref={canvas} aria-hidden="true" />
          {evidence.fact && <span className={evidence.fact.source === 'chart' ? 'mark-ring' : 'mark mark-figure'} style={place(shift(evidence.fact.box), size, 2.5)} />}
        </span>
      )}
      <span className="clipping-source">
        {doc.name}, page {evidence.page}
      </span>
    </button>
  );
}
