import { useRef } from 'react';
import { periodName } from '@/engine/periods';
import { useLibrary } from '@/lib/library';

export function AddButton({ className = 'main', children }: { className?: string; children: string }) {
  const { add } = useLibrary();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) void add(files.map((f) => ({ name: f.name, read: async () => new Uint8Array(await f.arrayBuffer()) })));
        }}
      />
    </>
  );
}

export function Jobs() {
  const { jobs, dismiss } = useLibrary();
  if (!jobs.length) return null;
  return (
    <ul className="jobs" aria-live="polite">
      {jobs.map((j) => (
        <li key={j.key} className={j.error ? 'job job-failed' : 'job'}>
          <span className="job-name">{j.name}</span>
          {j.error ? (
            <>
              <span>{j.error}</span>
              <button type="button" className="quiet" onClick={() => dismiss(j.key)}>
                Dismiss
              </button>
            </>
          ) : (
            <>
              <span>{j.total ? `Reading page ${j.done} of ${j.total}` : 'Waiting'}</span>
              <progress max={j.total || 1} value={j.done} aria-label={`Reading ${j.name}`} />
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export function DocumentsView() {
  const { docs, keeps, addSamples, removeDoc } = useLibrary();
  return (
    <div className="documents">
      <h1>Your documents</h1>
      <p className="lead">Results PDFs from the company’s investor page, BSE or NSE work best. They are read in this browser and are never uploaded.</p>
      <div className="row">
        <AddButton>Add PDFs</AddButton>
        {docs.length === 0 && (
          <button type="button" className="quiet" onClick={() => void addSamples()}>
            Use the sample company
          </button>
        )}
      </div>
      <Jobs />
      {!keeps && <p className="problem">This browser is not keeping files, so you will need to add them again next time. A private window does this.</p>}
      <ul className="doc-list">
        {docs.map((d) => (
          <li key={d.id}>
            <div>
              <h2>{d.name}</h2>
              <p>
                {d.company}
                {d.period && `, ${periodName(d.period, d.yearEnd)}`}
              </p>
              <p className="small">
                {d.pages.length} pages, {d.facts.filter((f) => f.period && f.value !== null).length.toLocaleString('en-US')} dated figures read.
                {d.scanned && ' Read from a scan, so compare important figures with the page.'}
                {d.facts.length < 10 && ' Very few tables were found in this file.'}
              </p>
            </div>
            <button type="button" className="quiet" onClick={() => removeDoc(d.id)} aria-label={`Remove ${d.name}`}>
              Remove
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
