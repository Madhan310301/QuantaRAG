import { type ReactNode, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Route, Switch, useLocation, Router as WouterRouter, Link } from 'wouter';
import {
  Activity, ArrowUpRight, BarChart3, BookOpen, Bot, Check, ChevronDown, ChevronLeft,
  ChevronRight, CircleHelp, Clock3, CloudUpload, Command, Database, FileCheck2, FileText,
  FolderOpen, HelpCircle, LayoutDashboard, Library, Menu, MoreHorizontal, Paperclip,
  PanelLeftClose, PanelLeftOpen, Plus, Search, Send, Settings2, ShieldCheck, Sparkles,
  Trash2, TriangleAlert, UploadCloud, X, Zap,
} from 'lucide-react';

const queryClient = new QueryClient();

type Doc = {
  id: string;
  name: string;
  company: string;
  period: string;
  pages: number;
  size: string;
  status: 'indexed' | 'indexing' | 'queued';
};

type Source = {
  company: string;
  period: string;
  page: number;
  quote: string;
  color: string;
};

const demoDocs: Doc[] = [
  { id: 'nvda-q4', name: 'NVIDIA FY2025 Q4 Results', company: 'NVDA', period: 'Q4 FY25', pages: 18, size: '2.4 MB', status: 'indexed' },
  { id: 'msft-q2', name: 'Microsoft FY2025 Q2 Earnings', company: 'MSFT', period: 'Q2 FY25', pages: 24, size: '3.1 MB', status: 'indexed' },
  { id: 'meta-q4', name: 'Meta Platforms Q4 2024 Results', company: 'META', period: 'Q4 2024', pages: 16, size: '1.8 MB', status: 'indexed' },
];

const demoSources: Source[] = [
  { company: 'NVIDIA', period: 'FY2025 Q4 Results', page: 4, color: 'bg-[#dff064]', quote: 'Data Center revenue was $39.1 billion, up 93% from a year ago and up 16% sequentially.' },
  { company: 'NVIDIA', period: 'FY2025 Q4 Results', page: 11, color: 'bg-[#dff064]', quote: 'We expect fiscal first quarter revenue to be $43.0 billion, plus or minus 2%.' },
  { company: 'Microsoft', period: 'FY2025 Q2 Earnings', page: 7, color: 'bg-[#86d6cc]', quote: 'Azure and other cloud services revenue grew 31%, driven by demand for AI services.' },
];

const suggestedQuestions = [
  'How did data center revenue grow sequentially?',
  'What is the outlook for next quarter?',
  'Compare AI infrastructure demand across these results.',
];

function AppIcon({ className = '' }: { className?: string }) {
  return <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-[#dff064] text-[#172638] ${className}`}><BarChart3 size={18} strokeWidth={2.4} /></span>;
}

function Sidebar({ collapsed, onCollapse }: { collapsed: boolean; onCollapse: () => void }) {
  const [location] = useLocation();
  const nav = [
    { label: 'Workspace', icon: LayoutDashboard, href: '/' },
    { label: 'Documents', icon: Library, href: '/documents' },
    { label: 'Saved research', icon: BookOpen, href: '/saved' },
  ];
  return (
    <aside className={`${collapsed ? 'w-[74px]' : 'w-[248px]'} flex shrink-0 flex-col border-r border-[#2e4050] bg-[#172638] text-[#d7dfdb] transition-[width] duration-300 max-md:fixed max-md:inset-y-0 max-md:z-40 ${collapsed ? 'max-md:-translate-x-full' : ''}`}>
      <div className="flex h-[76px] items-center gap-3 border-b border-[#2e4050] px-5">
        <AppIcon />
        {!collapsed && <div><div className="font-display text-[17px] font-bold tracking-[-.03em] text-[#f4f4e9]">ledger<span className="text-[#dff064]">/</span>rag</div><div className="font-mono text-[9px] uppercase tracking-[.18em] text-[#82939b]">research desk</div></div>}
      </div>
      <div className={`${collapsed ? 'px-3' : 'px-4'} pt-6`}>
        {!collapsed && <div className="mb-3 px-2 font-mono text-[9px] uppercase tracking-[.18em] text-[#82939b]">Analyze</div>}
        <nav className="space-y-1">
          {nav.map(({ label, icon: Icon, href }) => <Link key={label} href={href} data-testid={`link-${label.toLowerCase().replace(' ', '-')}`} className={`group flex items-center gap-3 rounded-lg px-2.5 py-2.5 text-[12px] font-semibold transition-colors ${location === href ? 'bg-[#273c4e] text-[#f7f7ed]' : 'text-[#9cabb0] hover:bg-[#213548] hover:text-[#f7f7ed]'}`}><Icon size={17} strokeWidth={1.8} /><span className={collapsed ? 'sr-only' : ''}>{label}</span>{label === 'Workspace' && !collapsed && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#dff064]" />}</Link>)}
        </nav>
      </div>
      <div className={`${collapsed ? 'px-3' : 'px-4'} mt-auto`}>
        {!collapsed && <div className="mb-3 rounded-xl border border-[#2e4655] bg-[#1c3041] p-3.5"><div className="mb-2 flex items-center gap-2 text-[11px] font-bold text-[#f7f7ed]"><ShieldCheck size={15} className="text-[#dff064]" /> Private workspace</div><p className="text-[10px] leading-[1.5] text-[#91a3a9]">Your documents stay in this session until you connect a retrieval key.</p><button data-testid="button-learn-security" className="mt-3 flex items-center gap-1 text-[10px] font-bold text-[#dff064] hover:underline">Learn about security <ArrowUpRight size={11} /></button></div>}
        <button onClick={onCollapse} data-testid="button-collapse-sidebar" className="mb-4 flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-[11px] font-semibold text-[#9cabb0] hover:bg-[#213548] hover:text-white">{collapsed ? <PanelLeftOpen size={17} /> : <><PanelLeftClose size={17} /><span>Collapse sidebar</span></>}</button>
        <div className="border-t border-[#2e4050] py-4">{!collapsed && <div className="flex items-center gap-2 px-2.5"><div className="grid h-7 w-7 place-items-center rounded-full bg-[#8bb7b5] text-[10px] font-bold text-[#172638]">AR</div><div className="min-w-0"><div className="truncate text-[11px] font-bold text-[#f0f1e9]">Alex Rivera</div><div className="truncate text-[10px] text-[#82939b]">Analyst workspace</div></div><button data-testid="button-user-menu" className="ml-auto text-[#82939b] hover:text-white"><MoreHorizontal size={16} /></button></div>}</div>
      </div>
    </aside>
  );
}

function Topbar({ onOpenSidebar }: { onOpenSidebar: () => void }) {
  const [showHelp, setShowHelp] = useState(false);
  return <header className="flex h-[76px] items-center justify-between border-b border-[#d5d9d1] bg-[#f6f6ed]/90 px-5 backdrop-blur md:px-8">
    <div className="flex items-center gap-3"><button onClick={onOpenSidebar} data-testid="button-open-sidebar" className="rounded-md p-1.5 text-[#53636b] hover:bg-[#e8ebe2] md:hidden"><Menu size={20} /></button><div><div className="font-mono text-[9px] uppercase tracking-[.18em] text-[#718085]">Research desk /</div><h1 className="font-display text-[20px] font-bold tracking-[-.045em] text-[#172638]">Earnings workspace</h1></div></div>
    <div className="flex items-center gap-2.5"><div className="hidden items-center gap-2 rounded-lg border border-[#d5d9d1] bg-[#fbfbf5] px-3 py-2 text-[11px] text-[#78858a] sm:flex"><Command size={13} /><span className="font-mono">K</span><span className="text-[#abb2af]">Search documents</span></div><button onClick={() => setShowHelp(!showHelp)} data-testid="button-help" className="relative rounded-lg p-2 text-[#68777b] hover:bg-[#e8ebe2] hover:text-[#172638]"><CircleHelp size={18} />{showHelp && <div className="absolute right-0 top-10 z-30 w-56 rounded-xl border border-[#d5d9d1] bg-[#fbfbf5] p-3 text-left shadow-xl"><div className="mb-1 text-[11px] font-bold text-[#172638]">Need a hand?</div><p className="text-[10px] leading-4 text-[#708087]">Upload results, index them, then ask a question. Citations point back to exact pages.</p></div>}</button><button data-testid="button-settings" className="rounded-lg p-2 text-[#68777b] hover:bg-[#e8ebe2] hover:text-[#172638]"><Settings2 size={18} /></button></div>
  </header>;
}

function StatusPill({ status }: { status: Doc['status'] }) {
  if (status === 'indexing') return <span className="flex items-center gap-1.5 text-[10px] font-bold text-[#b36d35]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#d98e49]" />Indexing</span>;
  if (status === 'queued') return <span className="flex items-center gap-1.5 text-[10px] font-bold text-[#708087]"><Clock3 size={12} />Queued</span>;
  return <span className="flex items-center gap-1.5 text-[10px] font-bold text-[#3c7f72]"><Check size={12} strokeWidth={2.5} />Indexed</span>;
}

function DocumentRow({ doc, onRemove }: { doc: Doc; onRemove: (id: string) => void }) {
  return <div data-testid={`row-document-${doc.id}`} className="group grid grid-cols-[minmax(0,1fr)_72px_90px_24px] items-center gap-3 border-b border-[#e2e4dc] py-3.5 last:border-0 md:grid-cols-[minmax(0,1fr)_100px_110px_24px]">
    <div className="flex min-w-0 items-center gap-3"><div className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-[#edc1b6] bg-[#fff4ef] text-[#bc6653]"><FileText size={15} /></div><div className="min-w-0"><div className="truncate text-[12px] font-bold text-[#263947]">{doc.name}</div><div className="mt-0.5 font-mono text-[9px] uppercase tracking-[.08em] text-[#8b9697]">{doc.company} · {doc.period}</div></div></div>
    <div className="font-mono text-[10px] text-[#718085]">{doc.pages} pages</div><div><StatusPill status={doc.status} /><div className="mt-1 font-mono text-[9px] text-[#a0a9a6]">{doc.size}</div></div><button onClick={() => onRemove(doc.id)} data-testid={`button-remove-${doc.id}`} className="rounded p-1 text-[#abb3af] opacity-0 transition-opacity hover:bg-[#fff0ed] hover:text-[#bc6653] group-hover:opacity-100"><Trash2 size={14} /></button>
  </div>;
}

function UploadPanel({ onFiles }: { onFiles: (files: FileList | null) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  return <div onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(e) => { e.preventDefault(); setDragging(false); onFiles(e.dataTransfer.files); }} className={`rounded-xl border border-dashed ${dragging ? 'border-[#839a28] bg-[#f0f7cf]' : 'border-[#b7c1b9] bg-[#f8f9f0]'} px-5 py-6 text-center transition-colors`}>
    <input ref={inputRef} type="file" accept=".pdf,application/pdf" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} />
    <div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-full bg-[#e7efbd] text-[#647b23]"><CloudUpload size={19} /></div><div className="text-[12px] font-bold text-[#324552]">Drop quarterly results here</div><div className="mt-1 text-[10px] text-[#8b9697]">PDF only · up to 25 MB per file</div><button onClick={() => inputRef.current?.click()} data-testid="button-select-files" className="mt-4 inline-flex items-center gap-2 rounded-md bg-[#172638] px-3.5 py-2 text-[10px] font-bold text-[#eaf3a7] transition-transform hover:-translate-y-0.5"><Plus size={13} /> Select PDF files</button>
  </div>;
}

function Sources({ sources }: { sources: Source[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return <div className="mt-5 border-t border-[#dfe3d9] pt-4"><div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2 font-mono text-[9px] font-medium uppercase tracking-[.17em] text-[#76858a]"><FileCheck2 size={13} /> Sources <span className="rounded bg-[#e6ebdf] px-1.5 py-0.5 text-[#5d6c6e]">{sources.length}</span></div><button data-testid="button-copy-sources" className="text-[10px] font-bold text-[#65777b] hover:text-[#172638]">Copy citations</button></div><div className="space-y-2">{sources.map((source, index) => <div key={`${source.company}-${source.page}`} className="overflow-hidden rounded-lg border border-[#dce1d8] bg-[#f9faf3]"><button onClick={() => setOpen(open === index ? null : index)} data-testid={`button-source-${index}`} className="flex w-full items-center gap-3 px-3 py-2.5 text-left"><span className={`grid h-6 w-6 place-items-center rounded ${source.color} font-mono text-[10px] font-bold text-[#314452]`}>{index + 1}</span><span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-bold text-[#324552]">{source.company} <span className="font-normal text-[#899594]">· {source.period}</span></span><span className="font-mono text-[9px] uppercase tracking-[.08em] text-[#84928f]">Page {source.page}</span></span>{open === index ? <ChevronDown size={15} className="text-[#788881]" /> : <ChevronRight size={15} className="text-[#788881]" />}</button>{open === index && <div className="border-t border-[#e1e4dc] px-3 pb-3 pt-2.5 text-[11px] leading-[1.55] text-[#66787d]"><span className="mr-1 text-[#ba765a]">“</span>{source.quote}<span className="ml-1 text-[#ba765a]">”</span><button data-testid={`button-open-page-${index}`} className="mt-2 flex items-center gap-1 text-[10px] font-bold text-[#547f79] hover:underline">Open page <ArrowUpRight size={11} /></button></div>}</div>)}</div></div>;
}

function Workspace() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [showApi, setShowApi] = useState(false);
  const [toast, setToast] = useState('');

  const useDemo = () => { setIsDemo(true); setDocs(demoDocs); setToast('Demo workspace loaded'); window.setTimeout(() => setToast(''), 2600); };
  const addFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const next = Array.from(files).filter((file) => file.type === 'application/pdf').map((file, i): Doc => ({ id: `${file.name}-${Date.now()}-${i}`, name: file.name.replace(/\.pdf$/i, ''), company: 'Local file', period: 'Pending review', pages: 0, size: `${(file.size / 1024 / 1024).toFixed(1)} MB`, status: 'queued' }));
    if (next.length) { setDocs((current) => [...current, ...next]); setToast(`${next.length} PDF${next.length > 1 ? 's' : ''} added to queue`); window.setTimeout(() => setToast(''), 2600); }
  };
  const indexDocs = () => {
    if (!docs.length) return;
    setDocs((current) => current.map((doc) => ({ ...doc, status: 'indexing' })));
    window.setTimeout(() => { setDocs((current) => current.map((doc) => ({ ...doc, status: 'indexed', pages: doc.pages || 12, period: doc.period === 'Pending review' ? 'Uploaded PDF' : doc.period }))); setToast('Documents indexed and ready'); window.setTimeout(() => setToast(''), 2600); }, 1800);
  };
  const ask = (value = question) => {
    if (!value.trim()) return;
    if (!isDemo) { setShowApi(true); return; }
    setQuestion(value); setIsAsking(true); setAnswer('');
    window.setTimeout(() => { setIsAsking(false); setAnswer('Data center revenue grew 16% sequentially to $39.1 billion in Q4 FY2025. The company expects this momentum to continue, with first-quarter revenue guided to $43.0 billion, plus or minus 2%.'); }, 1100);
  };

  return <div className="grain min-h-[100dvh] bg-[#f6f6ed] text-[#172638]">
    <div className="flex min-h-[100dvh]">
      <div className={`${mobileOpen ? 'block' : 'hidden'} fixed inset-0 z-30 bg-[#172638]/40 md:hidden`} onClick={() => setMobileOpen(false)} />
      <div className={`${mobileOpen ? 'block' : 'hidden'} md:block`}><Sidebar collapsed={collapsed} onCollapse={() => setCollapsed(!collapsed)} /></div>
      <main className="min-w-0 flex-1"><Topbar onOpenSidebar={() => setMobileOpen(true)} />
        <div className="mx-auto max-w-[1440px] px-5 py-7 md:px-8 md:py-9">
          <div className="mb-8 flex flex-col justify-between gap-4 lg:flex-row lg:items-end"><div className="animate-rise"><div className="mb-2 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[.2em] text-[#738186]"><span className="h-1.5 w-1.5 rounded-full bg-[#dff064]" />Private research environment</div><h2 className="font-display text-[32px] font-bold leading-[1.02] tracking-[-.055em] text-[#172638] md:text-[42px]">Ask better questions<br /><span className="text-[#64787b]">of the quarter.</span></h2><p className="mt-3 max-w-[470px] text-[12px] leading-5 text-[#718085]">Upload earnings results, build a focused evidence set, and interrogate it in plain English.</p></div><div className="animate-rise-delay flex items-center gap-2 self-start lg:self-end"><button onClick={useDemo} data-testid="button-load-demo" className="flex items-center gap-2 rounded-lg border border-[#c8d0c6] bg-[#fbfbf5] px-3.5 py-2.5 text-[10px] font-bold text-[#465962] transition-colors hover:border-[#9daE83] hover:bg-[#f1f5da]"><Zap size={14} className="text-[#839a28]" /> Load demo set</button><button onClick={() => setShowApi(true)} data-testid="button-connect-api" className="flex items-center gap-2 rounded-lg bg-[#172638] px-3.5 py-2.5 text-[10px] font-bold text-[#eaf3a7] transition-transform hover:-translate-y-0.5"><Settings2 size={14} /> Connect retrieval</button></div></div>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(360px,.9fr)]">
            <section className="animate-rise rounded-xl border border-[#d8ddd4] bg-[#fbfbf5] p-5 shadow-[0_8px_30px_rgba(34,57,64,.04)] md:p-6"><div className="mb-5 flex items-start justify-between"><div><div className="mb-1 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[.18em] text-[#7b898c]"><Database size={13} /> Evidence set</div><h3 className="font-display text-[18px] font-bold tracking-[-.035em]">Quarterly documents</h3></div><span data-testid="status-document-count" className="rounded-full bg-[#e9eedf] px-2.5 py-1 font-mono text-[10px] text-[#66776e]">{docs.length} {docs.length === 1 ? 'document' : 'documents'}</span></div>
              <UploadPanel onFiles={addFiles} />
              {docs.length > 0 && <div className="mt-5"><div className="mb-1 grid grid-cols-[minmax(0,1fr)_72px_90px_24px] gap-3 px-1 font-mono text-[8px] uppercase tracking-[.14em] text-[#a0aaa5] md:grid-cols-[minmax(0,1fr)_100px_110px_24px]"><span>Document</span><span>Length</span><span>State</span><span /></div>{docs.map((doc) => <DocumentRow key={doc.id} doc={doc} onRemove={(id) => setDocs((current) => current.filter((item) => item.id !== id))} />)}<button onClick={indexDocs} disabled={docs.every((doc) => doc.status === 'indexed')} data-testid="button-index-documents" className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#dff064] py-3 text-[11px] font-bold text-[#172638] transition-transform hover:-translate-y-0.5 disabled:cursor-default disabled:opacity-50 disabled:hover:translate-y-0"><Activity size={14} />{docs.some((doc) => doc.status === 'indexing') ? 'Indexing documents…' : docs.every((doc) => doc.status === 'indexed') ? 'Evidence set is indexed' : 'Index evidence set'}</button></div>}
              {docs.length === 0 && <div className="mt-5 flex items-start gap-3 rounded-lg border border-[#e5e7de] bg-[#f8f9f1] p-3.5"><div className="mt-0.5 text-[#839a28]"><FolderOpen size={16} /></div><div><div className="text-[11px] font-bold text-[#465962]">Your evidence set is empty</div><p className="mt-1 max-w-[390px] text-[10px] leading-4 text-[#85918e]">Start with a quarterly earnings release or investor presentation. You can also load the demo set to see how citations work.</p></div></div>}
            </section>
            <section className="animate-rise-delay relative overflow-hidden rounded-xl border border-[#2e4050] bg-[#203548] p-5 text-[#eff1e4] shadow-[0_10px_35px_rgba(23,38,56,.13)] md:p-6"><div className="absolute -right-12 -top-14 h-48 w-48 rounded-full border border-[#405565] opacity-60" /><div className="absolute -right-4 -top-6 h-32 w-32 rounded-full border border-[#405565] opacity-45" /><div className="relative"><div className="mb-1 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[.18em] text-[#9cb0ae]"><Bot size={14} className="text-[#dff064]" /> Research assistant <span className="rounded bg-[#334b5a] px-1.5 py-0.5 text-[8px] text-[#b9c8c4]">RAG</span></div><h3 className="font-display text-[18px] font-bold tracking-[-.035em]">Ask the evidence</h3><p className="mt-2 max-w-[420px] text-[11px] leading-5 text-[#aebcb8]">Answers are grounded in the documents you index. Every claim comes with a page-level source.</p>
                <div className="mt-6 rounded-xl border border-[#405666] bg-[#192d3e] p-3"><textarea value={question} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) ask(); }} data-testid="input-question" placeholder="Ask about revenue, guidance, margins…" className="min-h-[82px] w-full resize-none bg-transparent text-[12px] leading-5 text-[#f0f2e7] outline-none placeholder:text-[#789098]" /><div className="mt-3 flex items-center justify-between border-t border-[#344b5b] pt-3"><div className="flex items-center gap-2 text-[10px] text-[#748b93]"><Paperclip size={13} /> {docs.length ? `${docs.length} documents in context` : 'No documents in context'}</div><button onClick={() => ask()} disabled={isAsking || !question.trim()} data-testid="button-submit-question" className="flex items-center gap-2 rounded-md bg-[#dff064] px-3 py-2 text-[10px] font-bold text-[#172638] transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"><Send size={13} /> {isAsking ? 'Thinking…' : 'Ask question'}</button></div></div>
                {!answer && !isAsking && <div className="mt-5"><div className="mb-2 font-mono text-[9px] uppercase tracking-[.16em] text-[#84999c]">Try asking</div><div className="space-y-2">{suggestedQuestions.map((item, index) => <button onClick={() => ask(item)} key={item} data-testid={`button-suggestion-${index}`} className="flex w-full items-center justify-between rounded-lg border border-[#385263] px-3 py-2.5 text-left text-[10px] text-[#c2ceca] transition-colors hover:border-[#708b88] hover:bg-[#294255]"><span>{item}</span><ArrowUpRight size={13} className="shrink-0 text-[#91a79f]" /></button>)}</div></div>}
                {isAsking && <div className="mt-5 rounded-lg border border-[#385263] bg-[#1a3042] p-3.5"><div className="mb-3 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[.15em] text-[#a5b7b1]"><Sparkles size={13} className="text-[#dff064]" /> Reading your evidence</div><div className="h-1.5 w-full overflow-hidden rounded-full bg-[#344d5b]"><div className="animate-pulse-bar h-full w-full rounded-full bg-[#dff064]" /></div></div>}
                {answer && !isAsking && <div className="mt-5 rounded-lg border border-[#526868] bg-[#253f4c] p-4 animate-rise"><div className="mb-2 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[.15em] text-[#dff064]"><Check size={13} /> Grounded answer</div><p data-testid="text-answer" className="text-[12px] leading-[1.65] text-[#e6ece4]">{answer}</p><Sources sources={demoSources} /></div>}
              </div>
            </section>
          </div>
          <div className="mt-5 grid gap-5 md:grid-cols-[1fr_1fr]"><section className="rounded-xl border border-[#d8ddd4] bg-[#fbfbf5] p-5 md:p-6"><div className="flex items-start gap-3"><div className="grid h-9 w-9 place-items-center rounded-lg bg-[#e6ebdf] text-[#547c74]"><Search size={17} /></div><div><h3 className="font-display text-[15px] font-bold tracking-[-.025em]">Built for the question behind the question</h3><p className="mt-1.5 text-[11px] leading-5 text-[#718085]">Narrow your evidence set to the results that matter. The assistant uses semantic retrieval to find the relevant passage, not just the keyword.</p></div></div><div className="mt-5 flex items-center gap-4 border-t border-[#e3e6df] pt-4 font-mono text-[9px] uppercase tracking-[.12em] text-[#8a9795]"><span className="flex items-center gap-1.5"><FileCheck2 size={13} className="text-[#839a28]" /> Page citations</span><span className="flex items-center gap-1.5"><ShieldCheck size={13} className="text-[#839a28]" /> Evidence first</span></div></section><section className="rounded-xl border border-[#d8ddd4] bg-[#eef2e4] p-5 md:p-6"><div className="flex items-center justify-between"><div className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[.17em] text-[#6c7c78]"><Activity size={13} /> Workspace status</div><span className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[.12em] text-[#66827a]"><span className="h-1.5 w-1.5 rounded-full bg-[#729a48]" /> Local session</span></div><div className="mt-4 grid grid-cols-3 gap-3"><div><div data-testid="text-indexed-count" className="font-display text-2xl font-bold text-[#263d45]">{docs.filter((doc) => doc.status === 'indexed').length}</div><div className="mt-1 text-[9px] uppercase tracking-[.1em] text-[#7e8c87]">Indexed</div></div><div><div className="font-display text-2xl font-bold text-[#263d45]">{docs.reduce((sum, doc) => sum + doc.pages, 0) || '—'}</div><div className="mt-1 text-[9px] uppercase tracking-[.1em] text-[#7e8c87]">Pages ready</div></div><div><div className="font-display text-2xl font-bold text-[#263d45]">{answer ? '01' : '—'}</div><div className="mt-1 text-[9px] uppercase tracking-[.1em] text-[#7e8c87]">Questions</div></div></div></section></div>
          <footer className="mt-8 flex flex-col gap-2 border-t border-[#d8ddd4] pt-4 text-[10px] text-[#9aa4a0] sm:flex-row sm:items-center sm:justify-between"><span className="flex items-center gap-1.5"><ShieldCheck size={12} /> Session data is local until a retrieval provider is connected.</span><span className="font-mono uppercase tracking-[.1em]">ledger/rag · v0.1</span></footer>
        </div>
      </main>
    </div>
    {showApi && <div className="fixed inset-0 z-50 grid place-items-center bg-[#172638]/55 p-5 backdrop-blur-sm"><div role="dialog" aria-modal="true" className="w-full max-w-[430px] rounded-2xl border border-[#d5d9d1] bg-[#fbfbf5] p-6 shadow-2xl animate-rise"><div className="mb-5 flex items-start justify-between"><div className="grid h-10 w-10 place-items-center rounded-xl bg-[#fff0e9] text-[#ba765a]"><TriangleAlert size={19} /></div><button onClick={() => setShowApi(false)} data-testid="button-close-api-modal" className="rounded-md p-1 text-[#82908d] hover:bg-[#edf0e8]"><X size={18} /></button></div><h3 className="font-display text-[21px] font-bold tracking-[-.04em] text-[#172638]">Retrieval provider not connected</h3><p className="mt-2 text-[12px] leading-5 text-[#708087]">This workspace is ready for your provider key, but no key is available in this environment. Load the local demo set to explore the complete question-and-citation flow.</p><div className="mt-5 rounded-lg border border-[#e6e8de] bg-[#f3f5e9] p-3.5"><div className="flex items-center gap-2 text-[11px] font-bold text-[#465962]"><HelpCircle size={14} className="text-[#839a28]" /> What you can do now</div><ul className="mt-2 space-y-1.5 pl-5 text-[10px] leading-4 text-[#75837f]"><li>Upload and stage local PDF files</li><li>Preview the analyst workflow with demo evidence</li><li>Connect a retrieval key when your environment is configured</li></ul></div><div className="mt-5 flex justify-end gap-2"><button onClick={() => setShowApi(false)} data-testid="button-dismiss-api-modal" className="rounded-lg border border-[#cfd6ce] px-3.5 py-2.5 text-[10px] font-bold text-[#5d6c70] hover:bg-[#f0f2e9]">Not now</button><button onClick={() => { setShowApi(false); useDemo(); }} data-testid="button-modal-load-demo" className="rounded-lg bg-[#172638] px-3.5 py-2.5 text-[10px] font-bold text-[#eaf3a7]">Load demo set</button></div></div></div>}
    {toast && <div data-testid="status-toast" className="fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-lg bg-[#172638] px-4 py-3 text-[11px] font-bold text-[#eef3dd] shadow-xl animate-rise">{toast}</div>}
  </div>;
}

function Router() {
  return <ErrorBoundary resetKey={location.pathname}><Switch><Route path="/" component={Workspace} /><Route path="/documents" component={Workspace} /><Route path="/saved" component={Workspace} /><Route component={NotFound} /></Switch></ErrorBoundary>;
}

function App() {
  return <QueryClientProvider client={queryClient}><TooltipProvider><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><Router /></WouterRouter><Toaster /></TooltipProvider></QueryClientProvider>;
}

export default App;