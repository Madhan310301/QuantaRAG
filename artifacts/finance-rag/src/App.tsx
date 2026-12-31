import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { AiDialog } from '@/components/AiDialog';
import { AnswerCard } from '@/components/AnswerCard';
import { CheckView } from '@/components/CheckView';
import { CompareView } from '@/components/CompareView';
import { DocumentsView, Jobs } from '@/components/DocumentsView';
import { PageView } from '@/components/PageView';
import { Welcome } from '@/components/Welcome';
import { ask, type Evidence } from '@/engine/answer';
import { groupByCompany } from '@/engine/compare';
import { periodName } from '@/engine/periods';
import type { Doc } from '@/engine/types';
import { loadAi, saveAi } from '@/lib/gemini';
import { LibraryProvider, useLibrary } from '@/lib/library';

type View = 'ask' | 'compare' | 'check' | 'documents';
const VIEWS: { id: View; name: string }[] = [
  { id: 'ask', name: 'Ask' },
  { id: 'compare', name: 'Compare' },
  { id: 'check', name: 'Check numbers' },
  { id: 'documents', name: 'Documents' },
];

const SAVED = 'quantarag.questions';

function savedQuestions(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(SAVED) ?? '[]');
    return Array.isArray(list) ? list.filter((q): q is string => typeof q === 'string').slice(0, 20) : [];
  } catch {
    return [];
  }
}

export default function App() {
  return (
    <LibraryProvider>
      <Desk />
    </LibraryProvider>
  );
}

function Desk() {
  const { ready, docs, add } = useLibrary();
  const [view, setView] = useState<View>('ask');
  const [focus, setFocus] = useState<Evidence | null>(null);
  const [sheet, setSheet] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [ai, setAi] = useState(loadAi);
  const [dragging, setDragging] = useState(false);

  const show = useCallback((e: Evidence | null) => {
    setFocus(e);
  }, []);
  /** On a phone the page opens over the answer, but only when the person asks for it. */
  const open = useCallback((e: Evidence) => {
    setFocus(e);
    setSheet(true);
  }, []);

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = [...e.dataTransfer.files];
    if (files.length) void add(files.map((f) => ({ name: f.name, read: async () => new Uint8Array(await f.arrayBuffer()) })));
  };

  const valid = focus && docs.some((d) => d.id === focus.docId) ? focus : null;
  const withPage = view !== 'documents';

  return (
    <div
      className="app"
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={drop}
    >
      <header className="top">
        <p className="brand">
          Quanta<span>RAG</span>
        </p>
        {docs.length > 0 && (
          <nav aria-label="Main">
            {VIEWS.map((v) => (
              <button key={v.id} type="button" aria-current={view === v.id ? 'page' : undefined} onClick={() => setView(v.id)}>
                {v.name}
                {v.id === 'documents' && <span className="figures count"> {docs.length}</span>}
              </button>
            ))}
          </nav>
        )}
        {docs.length > 0 && (
          <button type="button" className="quiet top-ai" onClick={() => setAiOpen(true)}>
            AI settings
          </button>
        )}
      </header>

      {!ready ? (
        <p className="opening">Opening your documents…</p>
      ) : docs.length === 0 ? (
        <Welcome />
      ) : (
        <main className={withPage ? 'desk desk-split' : 'desk'}>
          <div className="work">
            {view !== 'documents' && <Jobs />}
            {/* Kept in place while hidden, so that answers and pasted text are not lost. */}
            <div hidden={view !== 'ask'}>
              <AskView docs={docs} focus={valid} onShow={show} onOpen={open} ai={ai} onAiSettings={() => setAiOpen(true)} />
            </div>
            {view === 'compare' && <CompareView docs={docs} focus={valid} onFocus={open} />}
            <div hidden={view !== 'check'}>
              <CheckView docs={docs} onFocus={show} onOpen={open} />
            </div>
            {view === 'documents' && <DocumentsView />}
          </div>
          {withPage && (
            <aside className={sheet && valid ? 'side side-open' : 'side'}>
              {valid ? <PageView focus={valid} onClose={() => setSheet(false)} /> : <p className="side-empty">The page a figure comes from opens here, with the line marked.</p>}
            </aside>
          )}
        </main>
      )}

      <footer className="foot">
        <p>QuantaRAG shows what documents say. It is not investment advice.</p>
      </footer>

      <AiDialog
        open={aiOpen}
        settings={ai}
        onClose={() => setAiOpen(false)}
        onSave={(s) => {
          saveAi(s);
          setAi(s);
        }}
      />
      {dragging && <div className="drop">Drop your PDFs to add them</div>}
    </div>
  );
}

function suggestions(docs: Doc[]): string[] {
  const doc = groupByCompany(docs)[0].find((d) => d.period?.span === 'Q');
  const when = doc?.period ? ` in ${periodName(doc.period, doc.yearEnd)}` : '';
  return [`How did revenue change${when}, YoY and QoQ?`, 'How has the EBIT margin moved over recent quarters?', 'Which segment grew fastest?', 'What dividend was declared?', `Net profit${when}`, 'What was the attrition rate?'];
}

interface AskProps {
  docs: Doc[];
  focus: Evidence | null;
  onShow: (e: Evidence | null) => void;
  onOpen: (e: Evidence) => void;
  ai: ReturnType<typeof loadAi>;
  onAiSettings: () => void;
}

function AskView({ docs, focus, onShow, onOpen, ai, onAiSettings }: AskProps) {
  const [draft, setDraft] = useState('');
  const [questions, setQuestions] = useState(savedQuestions);
  const results = useMemo(() => questions.map((q) => ({ question: q, answers: ask(q, { docs }) })), [questions, docs]);
  const list = useRef<HTMLDivElement>(null);
  const ideas = useMemo(() => suggestions(docs).filter((s) => !questions.includes(s)), [docs, questions]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED, JSON.stringify(questions));
    } catch {
      // Without storage the questions last until the page is closed.
    }
  }, [questions]);

  // Coming back later: show the page behind the newest answer straight away.
  useEffect(() => {
    if (!focus) onShow(results.flatMap((r) => r.answers).find((a) => a.evidence[0])?.evidence[0] ?? null);
    // Only when the documents change. A new question sets its own page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs]);

  const submit = (question: string) => {
    const q = question.trim();
    if (!q) return;
    setQuestions((all) => [q, ...all.filter((x) => x !== q)].slice(0, 20));
    setDraft('');
    onShow(ask(q, { docs }).find((a) => a.evidence[0])?.evidence[0] ?? null);
    requestAnimationFrame(() => list.current?.scrollIntoView({ block: 'nearest' }));
  };

  return (
    <div className="ask">
      <h1 className="unseen">Ask about your documents</h1>
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit(draft);
        }}
      >
        <label htmlFor="question">Ask about {groupByCompany(docs).map((g) => g[0].company).slice(0, 3).join(', ')}</label>
        <div className="ask-line">
          <input id="question" type="text" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="What was net profit in Q4 FY26?" autoComplete="off" maxLength={300} />
          <button type="submit" className="main" disabled={!draft.trim()}>
            Ask
          </button>
        </div>
      </form>
      {ideas.length > 0 && (
        <ul className="ideas" aria-label="Questions to try">
          {ideas.slice(0, questions.length ? 3 : 6).map((s) => (
            <li key={s}>
              <button type="button" onClick={() => submit(s)}>
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div ref={list} className="answers" aria-live="polite">
        {results.map(({ question, answers }) => (
          <AnswerCard
            key={question}
            question={question}
            answers={answers}
            docs={docs}
            focus={focus}
            onFocus={onOpen}
            onRemove={() => setQuestions((all) => all.filter((q) => q !== question))}
            ai={ai}
            onAiSettings={onAiSettings}
          />
        ))}
      </div>
    </div>
  );
}
