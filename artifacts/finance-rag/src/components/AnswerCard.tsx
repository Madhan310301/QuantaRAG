import { useState } from 'react';
import { signed, type Answer, type Change, type Evidence } from '@/engine/answer';
import { checkText } from '@/engine/check';
import { formatValue } from '@/engine/numbers';
import type { Doc } from '@/engine/types';
import { explain, type AiSettings } from '@/lib/gemini';
import { MarkedText } from './CheckView';
import { Clipping } from './PageView';

interface Props {
  question: string;
  answers: Answer[];
  docs: Doc[];
  focus: Evidence | null;
  onFocus: (e: Evidence) => void;
  onRemove: () => void;
  ai: AiSettings | null;
  onAiSettings: () => void;
}

const idOf = (e: Evidence | null) => e?.fact?.id ?? e?.passage?.id;

const changeWords = (c: Change) =>
  c.kind === 'yoy' ? `on a year earlier, ${c.from.name}` : c.kind === 'qoq' ? `on the quarter before, ${c.from.name}` : `from ${c.from.name} to ${c.to.name}`;

export function AnswerCard({ question, answers, docs, focus, onFocus, onRemove, ai, onAiSettings }: Props) {
  const [copied, setCopied] = useState(false);
  const [plain, setPlain] = useState<{ state: 'idle' | 'working' | 'done' | 'failed'; text: string }>({ state: 'idle', text: '' });
  const answered = answers.some((a) => a.kind !== 'none');

  const copy = async () => {
    const lines = answers.flatMap((a) => [
      a.kind === 'quotes' ? a.passages.map((p) => `“${p.text}”`).join('\n') : a.headline,
      ...a.changes.map((c) => c.working),
      ...[...new Set(a.evidence.map((e) => `Source: ${e.caption}`))],
    ]);
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const explainIt = async () => {
    if (!ai) return onAiSettings();
    setPlain({ state: 'working', text: '' });
    try {
      setPlain({ state: 'done', text: await explain(question, answers, docs, ai) });
    } catch (error) {
      setPlain({ state: 'failed', text: (error as Error).message });
    }
  };

  return (
    <article className="answer">
      <header className="answer-head">
        <h2>{question}</h2>
        <button type="button" className="quiet" onClick={onRemove} aria-label={`Remove the question: ${question}`}>
          Remove
        </button>
      </header>

      {answers.map((answer, i) => (
        <One key={i} answer={answer} focus={focus} onFocus={onFocus} />
      ))}

      {plain.state === 'working' && <p className="plain-wait">Asking Gemini…</p>}
      {plain.state === 'failed' && <p className="problem">{plain.text}</p>}
      {plain.state === 'done' && (
        <div className="plain">
          <h3>In plain words, written by Gemini</h3>
          <MarkedText text={plain.text} claims={checkText(plain.text, { docs }, question)} onFocus={onFocus} />
          <p className="small">Each number above was checked against your documents. Select one to see where it comes from.</p>
        </div>
      )}

      {answered && (
        <footer className="answer-foot">
          <button type="button" className="quiet" onClick={copy}>
            {copied ? 'Copied' : 'Copy with sources'}
          </button>
          <button type="button" className="quiet" onClick={explainIt} disabled={plain.state === 'working'}>
            Explain in plain words
          </button>
        </footer>
      )}
    </article>
  );
}

function One({ answer, focus, onFocus }: { answer: Answer; focus: Evidence | null; onFocus: (e: Evidence) => void }) {
  const [all, setAll] = useState(false);
  const main = answer.points[answer.points.length - 1];
  const shown = all ? answer.evidence : answer.evidence.slice(0, answer.kind === 'ranking' || answer.kind === 'trend' ? 1 : 2);
  const change = answer.changes.find((c) => c.kind === 'between');

  return (
    <div className="one">
      {(answer.kind === 'figure' || answer.kind === 'change') && main && (
        <div className="result">
          <p className="result-label">{answer.label}</p>
          {change ? (
            <p className="result-pair">
              {answer.points.map((p) => (
                <span key={p.name}>
                  <strong>{formatValue(p.fact.value!, p.fact.unit)}</strong> {p.name}
                </span>
              ))}
            </p>
          ) : (
            <>
              <p className="result-value">{formatValue(main.fact.value!, main.fact.unit)}</p>
              <p className="result-when">
                {main.name}, {main.dates}
              </p>
            </>
          )}
          {answer.changes.map((c) => (
            <div key={c.kind} className="change">
              <p>
                {c.result === null ? (
                  c.working
                ) : (
                  <>
                    <strong className={c.result < 0 ? 'down' : 'up'}>
                      {signed(c.result)}
                      {c.points ? ' points' : '%'}
                    </strong>{' '}
                    {changeWords(c)}
                  </>
                )}
              </p>
              {c.result !== null && <p className="working figures">{c.working}</p>}
            </div>
          ))}
        </div>
      )}

      {answer.kind === 'trend' && <Trend answer={answer} focus={focus} onFocus={onFocus} />}

      {answer.kind === 'ranking' && (
        <ol className="ranking">
          {answer.ranking.map((r) => {
            const most = Math.max(...answer.ranking.map((x) => Math.abs(x.value))) || 1;
            const evidence = answer.evidence.find((e) => e.fact?.id === r.fact.id) ?? answer.evidence[0];
            return (
              <li key={r.fact.id}>
                <button type="button" onClick={() => onFocus(evidence)} aria-pressed={idOf(focus) === r.fact.id}>
                  <span className="ranking-name">{r.label}</span>
                  <span className="ranking-value figures">{r.shown}</span>
                  <span className={r.value < 0 ? 'ranking-bar less' : 'ranking-bar'} style={{ width: `${Math.max(1, (Math.abs(r.value) / most) * 100)}%` }} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {answer.kind === 'quotes' && (
        <>
          <p>{answer.headline}</p>
          <ul className="quotes">
            {answer.passages.map((p, i) => (
              <li key={p.id}>
                <button type="button" onClick={() => onFocus(answer.evidence[i])} aria-pressed={idOf(focus) === p.id}>
                  {p.section && <strong>{p.section} </strong>}
                  <q>{p.text}</q>
                  <span className="clipping-source">{answer.evidence[i].caption}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {answer.kind === 'none' && (
        <div className="none">
          <p className="none-title">{answer.headline}</p>
          <p>{answer.reason}</p>
        </div>
      )}

      {answer.kind !== 'quotes' && shown.length > 0 && (
        <div className="clippings">
          {shown.map((e) => (
            <Clipping key={idOf(e)} evidence={e} active={idOf(focus) === idOf(e)} onOpen={() => onFocus(e)} />
          ))}
          {answer.evidence.length > shown.length && (
            <button type="button" className="quiet" onClick={() => setAll(true)}>
              Show {answer.evidence.length - shown.length} more {answer.evidence.length - shown.length === 1 ? 'source' : 'sources'}
            </button>
          )}
        </div>
      )}

      {answer.notes.length > 0 && (
        <div className="notes">
          <h3>Before you use this</h3>
          <ul>
            {answer.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Trend({ answer, focus, onFocus }: { answer: Answer; focus: Evidence | null; onFocus: (e: Evidence) => void }) {
  const values = answer.points.map((p) => p.fact.value!);
  const top = Math.max(...values, 0);
  const low = Math.min(...values, 0);
  const range = top - low || 1;
  const change = answer.changes[0];
  return (
    <div className="trend">
      <p className="result-label">{answer.label}</p>
      <div className="bars" style={{ gridTemplateColumns: `repeat(${values.length}, minmax(3.4rem, 1fr))` }}>
        {answer.points.map((p) => (
          <button
            key={p.fact.id}
            type="button"
            className="bar"
            aria-pressed={idOf(focus) === p.fact.id}
            aria-label={`${p.name}: ${formatValue(p.fact.value!, p.fact.unit)}`}
            onClick={() => onFocus({ docId: p.fact.docId, page: p.fact.page, fact: p.fact, passage: null, caption: '' })}
          >
            <span className="bar-value figures">{p.fact.unit.scale === '%' ? `${p.fact.value}%` : p.fact.value!.toLocaleString('en-US')}</span>
            <span className="bar-space">
              <span
                className={p.fact.value! < 0 ? 'bar-fill less' : 'bar-fill'}
                style={{ height: `${(Math.abs(p.fact.value!) / range) * 100}%`, bottom: `${((Math.min(p.fact.value!, 0) - low) / range) * 100}%` }}
              />
            </span>
            <span className="bar-name">{p.name}</span>
          </button>
        ))}
      </div>
      <p className="small">
        {answer.unit && !['%', ''].includes(answer.unit.scale) && `In ${answer.unit.currency}${answer.unit.currency ? ' ' : ''}${answer.unit.scale}. `}
        {change?.result != null && `${signed(change.result)}${change.points ? ' points' : '%'} from ${change.from.name} to ${change.to.name}. `}
        Select a bar to see its source.
      </p>
    </div>
  );
}
