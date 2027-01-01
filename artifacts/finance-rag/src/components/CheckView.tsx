import { useMemo, useRef, useState } from 'react';
import type { Evidence } from '@/engine/answer';
import { checkText, type Claim, type Status } from '@/engine/check';
import type { Doc } from '@/engine/types';

const WORDS: Record<Status, { short: string; many: string; sign: string }> = {
  match: { short: 'Matches', many: 'match', sign: '✓' },
  differs: { short: 'Does not match', many: 'don’t match', sign: '✕' },
  elsewhere: { short: 'Check by hand', many: 'to check by hand', sign: '?' },
  missing: { short: 'Not found', many: 'not found', sign: '–' },
};

export const EXAMPLE =
  'Tarnavel’s revenue for Q1 FY27 was ₹5,231 crore (US$ 534 million), a growth of 9.2% year on year. Net profit in Q1 FY27 was ₹640 crore. Free cash flow in FY26 was ₹2,472 crore, and attrition in Q4 FY26 was 11.4%.';

/** Text with each number marked by whether the documents agree with it. */
export function MarkedText({ text, claims, onFocus, onPick }: { text: string; claims: Claim[]; onFocus: (e: Evidence) => void; onPick?: (c: Claim) => void }) {
  const parts: (string | Claim)[] = [];
  let at = 0;
  for (const claim of claims) {
    if (claim.start < at) continue;
    parts.push(text.slice(at, claim.start), claim);
    at = claim.end;
  }
  parts.push(text.slice(at));
  return (
    <p className="marked">
      {parts.map((part, i) =>
        typeof part === 'string' ? (
          part
        ) : (
          <button
            key={i}
            type="button"
            className={`claim claim-${part.status}`}
            title={part.reason}
            onClick={() => {
              onPick?.(part);
              if (part.evidence[0]) onFocus(part.evidence[0]);
            }}
          >
            {part.text}
            <span aria-hidden="true"> {WORDS[part.status].sign}</span>
            <span className="unseen"> ({WORDS[part.status].short})</span>
          </button>
        ),
      )}
    </p>
  );
}

export function CheckView({ docs, onFocus, onOpen }: { docs: Doc[]; onFocus: (e: Evidence | null) => void; onOpen: (e: Evidence) => void }) {
  const [draft, setDraft] = useState('');
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<Claim | null>(null);
  const claims = useMemo(() => (text ? checkText(text, { docs }) : []), [text, docs]);
  const list = useRef<HTMLUListElement>(null);

  const run = (value: string) => {
    setDraft(value);
    setText(value.trim());
    setPicked(null);
    const first = checkText(value.trim(), { docs });
    onFocus((first.find((c) => c.status === 'differs' && c.evidence[0]) ?? first.find((c) => c.evidence[0]))?.evidence[0] ?? null);
  };

  const pick = (claim: Claim) => {
    setPicked(claim);
    list.current?.children[claims.indexOf(claim)]?.scrollIntoView({ block: 'nearest' });
  };

  const counts = (['match', 'differs', 'elsewhere', 'missing'] as Status[])
    .map((s) => ({ s, n: claims.filter((c) => c.status === s).length }))
    .filter((c) => c.n);
  const hasSample = docs.some((d) => /^tarnavel/i.test(d.company));

  return (
    <div className="check">
      <h1>Check the numbers in any text</h1>
      <p className="lead">Paste an AI answer, a news story or your own notes. Every figure is compared with your documents.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) run(draft);
        }}
      >
        <label htmlFor="claim-text">Text to check</label>
        <textarea id="claim-text" rows={6} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={8000} />
        <div className="row">
          <button type="submit" className="main" disabled={!draft.trim()}>
            Check numbers
          </button>
          {hasSample && (
            <button type="button" className="quiet" onClick={() => run(EXAMPLE)}>
              Try an example with mistakes in it
            </button>
          )}
        </div>
      </form>

      {text && (
        <section className="check-result" aria-live="polite">
          {claims.length === 0 ? (
            <div className="none">
              <p className="none-title">There are no figures in this text.</p>
              <p>Add a sentence with an amount or a percentage, such as “Revenue was ₹5,231 crore in Q1 FY27”.</p>
            </div>
          ) : (
            <>
              <ul className="tally">
                {counts.map(({ s, n }) => (
                  <li key={s} className={`tally-${s}`}>
                    <strong>{n}</strong> {n === 1 ? WORDS[s].short.toLowerCase() : WORDS[s].many}
                  </li>
                ))}
              </ul>
              <MarkedText text={text} claims={claims} onFocus={onOpen} onPick={pick} />
              <ul className="findings" ref={list}>
                {claims.map((c, i) => (
                  <li key={i} className={`finding finding-${c.status}`}>
                    <button
                      type="button"
                      aria-pressed={picked === c}
                      disabled={!c.evidence[0]}
                      onClick={() => {
                        setPicked(c);
                        onOpen(c.evidence[0]);
                      }}
                    >
                      <span className="finding-top">
                        <strong className="figures">{c.text}</strong> {WORDS[c.status].short}
                      </span>
                      <span>{c.reason}</span>
                      {c.evidence[0] && <span className="clipping-source">{c.evidence[0].caption}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}
