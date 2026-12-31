import { useMemo, useState } from 'react';
import { signed, type Evidence } from '@/engine/answer';
import { compare, groupByCompany, type CompareCell, type CompareTable } from '@/engine/compare';
import { formatValue } from '@/engine/numbers';
import type { Doc } from '@/engine/types';

const clean = (value: string | number) => {
  const text = String(value);
  // A leading = + - @ would be run as a formula by a spreadsheet.
  const safe = /^[=+\-@]/.test(text) && Number.isNaN(Number(text)) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

function download(tables: CompareTable[], docs: Doc[]) {
  const names = new Map(docs.map((d) => [d.id, d.name]));
  const rows = [['Company', 'Figure', 'Period', 'Value', 'Currency', 'Unit', 'Document', 'Page', 'Notes']];
  for (const t of tables)
    for (const r of t.rows)
      for (const c of r.cells)
        if (c) rows.push([t.company, r.name, c.name, String(c.fact.value), c.fact.unit.currency, c.fact.unit.scale, names.get(c.fact.docId) ?? '', String(c.fact.page), c.notes.join(' ')]);
  // The mark at the start lets Excel show the ₹ sign.
  const file = new Blob([`\ufeff${rows.map((r) => r.map(clean).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'QuantaRAG comparison.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function CompareView({ docs, focus, onFocus }: { docs: Doc[]; focus: Evidence | null; onFocus: (e: Evidence) => void }) {
  const [span, setSpan] = useState<'Q' | 'Y'>('Q');
  const [open, setOpen] = useState<CompareCell | null>(null);
  const tables = useMemo(() => groupByCompany(docs).map((g) => compare(g, span)).filter((t) => t.periods.length > 0), [docs, span]);

  return (
    <div className="compare">
      <h1>Compare periods</h1>
      <p className="lead">The main figures from all your documents, side by side. Select a figure to see where it is printed.</p>
      <div className="row">
        <div className="switch" role="group" aria-label="Length of period">
          <button type="button" aria-pressed={span === 'Q'} onClick={() => setSpan('Q')}>
            Quarters
          </button>
          <button type="button" aria-pressed={span === 'Y'} onClick={() => setSpan('Y')}>
            Full years
          </button>
        </div>
        <button type="button" className="quiet" onClick={() => download(tables, docs)} disabled={!tables.length}>
          Download for Excel (CSV)
        </button>
      </div>

      {tables.length === 0 && (
        <div className="none">
          <p className="none-title">Your documents have no {span === 'Q' ? 'quarterly' : 'yearly'} tables that could be read.</p>
          <p>Switch to {span === 'Q' ? 'full years' : 'quarters'}, or add another results PDF.</p>
        </div>
      )}

      {tables.map((t) => (
        <section key={t.company}>
          <h2>{t.company}</h2>
          <div className="table-frame" tabIndex={0} role="region" aria-label={`Figures for ${t.company}`}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Figure</th>
                  {t.periods.map((p) => (
                    <th key={p.name} scope="col" title={p.dates}>
                      {p.name}
                    </th>
                  ))}
                  <th scope="col">On a year earlier</th>
                </tr>
              </thead>
              <tbody>
                {t.rows.map((r) => {
                  const unit = r.cells.find(Boolean)?.fact.unit;
                  return (
                    <tr key={r.name}>
                      <th scope="row">
                        {r.name}
                        {unit && (unit.currency || unit.scale) && unit.scale !== '%' && <span className="unit"> {[unit.currency, unit.scale === 'per share' ? '' : unit.scale].filter(Boolean).join(' ')}</span>}
                      </th>
                      {r.cells.map((c, i) => (
                        <td key={t.periods[i].name} className="figures">
                          {c ? (
                            <button
                              type="button"
                              aria-pressed={focus?.fact?.id === c.fact.id}
                              title={formatValue(c.fact.value!, c.fact.unit)}
                              onClick={() => {
                                setOpen(c);
                                onFocus(c.evidence[0]);
                              }}
                            >
                              {c.fact.unit.scale === '%' ? `${c.fact.value}%` : c.fact.value!.toLocaleString('en-US')}
                              {c.notes.some((n) => /^Printed under|gives/.test(n)) && <span className="star" title="Has a note">*</span>}
                            </button>
                          ) : (
                            <span className="gap" title="Not in your documents">
                              –
                            </span>
                          )}
                        </td>
                      ))}
                      <td className="figures">
                        {r.change ? (
                          <span title={r.change.working}>
                            <strong className={r.money ? (r.change.result! < 0 ? 'down' : 'up') : undefined}>
                              {signed(r.change.result!)}
                              {r.change.points ? ' pts' : '%'}
                            </strong>
                            <span className="unit">{r.change.to.name}</span>
                          </span>
                        ) : (
                          <span className="gap">–</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {tables.length > 0 && <p className="small">A dash means your documents do not print that figure clearly. A star means there is a note about it.</p>}
      {open && open.notes.length > 0 && focus?.fact?.id === open.fact.id && (
        <div className="notes" aria-live="polite">
          <h3>
            About {formatValue(open.fact.value!, open.fact.unit)} in {open.name}
          </h3>
          <ul>
            {open.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
