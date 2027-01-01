# QuantaRAG

**Ask about a company's results, and see the line each figure came from.**

![QuantaRAG answering a question about a made-up sample company, marking the figure on the filing, and then checking a paragraph that has wrong numbers in it](docs/demo.gif)

Company results come as long PDFs. Search finds the word but not the answer. AI tools answer in a confident sentence, and nothing on the screen tells you when the number is wrong.

QuantaRAG reads the PDF in your browser, finds the figure, does the arithmetic and marks the exact line on the real page. If the document doesn't give the figure, it says so.

## What you can do

| | |
|---|---|
| **Ask** | "How did revenue change in Q1 FY27, YoY and QoQ?" You get the figure, the growth with its working, and the line from the filing. |
| **Compare** | Revenue, profit, margins, earnings per share, staff and more, period by period, from all your PDFs. Each figure opens its page. Downloads as a spreadsheet file (CSV). |
| **Check numbers** | Paste an AI answer or a news story. Each number is marked as a match, a mismatch, one to check by hand, or not found, with the reason. |

It works without an account, a server or an API key, and your PDFs are never uploaded.

## Why it can be trusted more than a plain chatbot

- **Figures are never generated.** They are copied from a table on a page you can see.
- **It keeps track of what a number is.** Each one is stored with its row, period, currency, unit, and whether it covers the group or the parent company alone.
- **It points out traps.** For the sample company's FY26 net income, it gives ₹2,220 crore, and tells you that another document says ₹2,379 crore because that one leaves out a one-time cost.
- **It would rather say no.** It won't offer casino revenue when you ask for revenue, or guess at a smudged digit in a scan.

## How well it works

| Test | Right | Declined | Wrong or incomplete |
|---|---|---|---|
| The made-up sample company: 71 questions on the three PDFs in this repository | 71 | 0 | 0 |
| A large listed company's real results: 75 questions on three PDFs | 75 | 0 | 0 |
| New filings, first try: 34 questions on five PDFs | 28 | 5 | 1 |
| Companies the app was not built on, first try with an earlier version: 27 questions on four PDFs | 23 | 0 | 4 |

The expected answers were written down from the documents, not taken from the app.

- **The first two rows** show that known questions keep working. The app was improved using them, and the sample PDFs have a clean layout made for this project, so neither row predicts how well new documents will do. The real company is not named here and its PDFs are not included.
- **New filings** are from Ulta Beauty, Costco, Intel, PepsiCo and Best Buy. The app had been improved on other filings from these companies. None of the 28 answers had a false figure. In the one marked incomplete, it found the right revenue but could not work out the growth.
- **New companies** are MGM Resorts, McDonald's, PG&E and Pfizer. Two of the four wrong answers had the right number with the wrong unit. The other two gave one part of revenue instead of the total. The causes were then fixed.

The American filings come from [FinanceBench](https://github.com/patronus-ai/financebench) and are not included here.

Run the first test yourself with `npx pnpm@10 --filter @workspace/finance-rag run accuracy`.

## How it works

```mermaid
flowchart LR
    A[Results PDF] --> B[Text with its position on the page]
    B --> C[Tables: row, period, unit, group or parent]
    B --> D[Sentences]
    Q[Question] --> E[Figure, period and comparison asked for]
    C --> F{Clear match?}
    D --> F
    E --> F
    F -- yes --> G[Figure, working and marked line]
    F -- no --> H[Says what is missing]
```

1. **Read.** PDF.js gives each piece of text and its position. The engine rebuilds rows and columns from the positions, and works out which quarter or year each column belongs to, even when "Quarter Ended" and "Year Ended" share one table.
2. **Find.** Words for the same figure are treated as equal, so "PAT", "net profit" and "Net Income" meet. A row must cover everything you asked for. Sentences are searched with BM25-style ranking.
3. **Answer.** Growth is worked out from the two printed figures, using the same row where possible. Other rows and documents are checked for a different value.

The engine is plain TypeScript in [`artifacts/finance-rag/src/engine`](artifacts/finance-rag/src/engine), with no AI model in it.

**Optional AI.** With your own Gemini key, the app can explain an answer in plain words. It sends the question and the matching lines to Google. Every number in the reply is then checked against your documents, like any other text.

## Run it

You need [Git](https://git-scm.com) and [Node.js 22](https://nodejs.org) or newer.

```bash
git clone https://github.com/Madhan310301/QuantaRAG.git
cd QuantaRAG
npx pnpm@10 install
npx pnpm@10 --filter @workspace/finance-rag run dev
```

Then open http://localhost:5173. Press Ctrl+C in the terminal to stop it.

To test, run `npx pnpm@10 --filter @workspace/finance-rag run test`.

The site is static, so it can be hosted free. `vercel.json` is already set up for Vercel.

## Limits

- It is built for results releases and exchange filings with tables in English. Annual reports and unusual layouts are less tested.
- Real filings from only one Indian company have been tested so far. The others are American.
- A PDF made only of page pictures has no text to read. Scans with a text layer work, and the app warns that digits can be misread.
- It reads what the document prints. It does not judge whether a company is a good investment.

## The original Python version

This project began as a course assignment: a RAG app with PyPDF, ChromaDB, OpenAI embeddings and GPT-4o. That version is kept in [`artifacts/finance-rag`](artifacts/finance-rag) (`app.py`, `ingest.py`, `rag.py`, `api/main.py`). Its saved test run answered 3 of 9 answerable questions and declined the other 6, although most of those answers are in the PDFs. That result is why this version was built.

## Credits

Built by [Madhan Kumar T](https://madhankumart.in). Tarnavel Systems, the sample company, does not exist: [`make_samples.py`](artifacts/finance-rag/samples/make_samples.py) makes its PDFs, and every figure in them is invented. This project is not connected with or approved by any company. Set in [Anek Latin](https://fonts.google.com/specimen/Anek+Latin) by Ek Type.
