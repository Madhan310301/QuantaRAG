import { useLibrary } from '@/lib/library';
import clipping from '../hero-clipping.webp';
import { AddButton, Jobs } from './DocumentsView';

export function Welcome() {
  const { jobs, addSamples } = useLibrary();
  const busy = jobs.some((j) => !j.error);
  return (
    <main className="welcome">
      <h1>Every figure, with the line it came from.</h1>
      <p className="lead">
        Ask a question about a company’s results PDF. QuantaRAG finds the figure, does the arithmetic and marks the exact line on the page, so you can see for yourself.
      </p>
      <div className="row">
        <AddButton>Add a results PDF</AddButton>
        <button type="button" className="second" onClick={() => void addSamples()} disabled={busy}>
          Try it with a sample company
        </button>
      </div>
      <Jobs />

      <figure className="exhibit">
        <blockquote>“Revenue for the June 2026 quarter grew 9.2% on the year.”</blockquote>
        <div className="exhibit-paper">
          <div className="exhibit-strip">
          <img src={clipping} width={1860} height={468} alt="Part of a sample company’s filing. Revenue from operations: 5,231 for the quarter ended 30 June 2026, and 4,569 for the quarter ended 30 June 2025." />
          <span className="mark mark-figure exhibit-now" />
          <span className="mark mark-figure exhibit-then" />
          </div>
        </div>
        <figcaption>
          <strong>It grew 14.5%.</strong> The sentence above sounds right. Page 2 of the filing shows it is not: 5,231 crore against 4,569 crore a year earlier. (Tarnavel Systems is made up, to show how this works.)
        </figcaption>
      </figure>

      <dl className="promises">
        <div>
          <dt>It says when it doesn’t know</dt>
          <dd>If your documents don’t give a figure, you are told so. It never fills the gap with a guess.</dd>
        </div>
        <div>
          <dt>It checks other people’s numbers</dt>
          <dd>Paste an AI answer or a news story, and each figure in it is compared with the filing.</dd>
        </div>
        <div>
          <dt>Your files stay with you</dt>
          <dd>PDFs are read inside your browser. Nothing is uploaded, and no account or key is needed.</dd>
        </div>
      </dl>
    </main>
  );
}
