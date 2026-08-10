# Finance RAG

An analyst workspace for uploading quarterly financial-results PDFs, indexing them
with page-aware metadata, and asking plain-English questions with citations.

## Note on Model Substitution

This project uses Google Gemini (`gemini-embedding-001` for embeddings,
`gemini-2.5-flash` for generation, via `GEMINI_API_KEY`) instead of the OpenAI
models specified in the assignment brief (`text-embedding-3-small`, `GPT-4o`).
Functionally equivalent RAG pipeline — retrieval, chunking, citation, and
honest-refusal behavior all follow the spec exactly.

Reasoning: Gemini was selected for this build instead of using OpenAI billing
access. The provider key must come from a Gemini-enabled Google AI project.

## Chosen company + PDF links

Company: HCLTech (HCL Technologies Limited)

Source: [HCLTech Investor Relations — Financial Results](https://www.hcltech.com/investor-relations/financial-results)

Exact PDFs supplied for this run:

1. `hcltech-q1-fy26-investor-release.pdf` — Q1 FY26, quarter ended June 30, 2025
2. `hcltech-q4-fy26-investor-release.pdf` — Q4 and Annual FY26, quarter ended March 31, 2026
3. `Financial-Results-for-the-quarter-ended-June-30-2026.pdf` — Q1 FY27, quarter ended June 30, 2026

The files are present in `data/`. The first pages identify the releases as HCLTech
Q1 FY26, Q4 & Annual FY2026, and the unaudited financial results for the quarter
ended June 30, 2026, respectively.

## Setup and run

```bash
cp .env.example .env
# Add GEMINI_API_KEY to .env
pip install -r requirements.txt
streamlit run app.py
```

Optional API:

```bash
uvicorn api.main:app --reload
```

The Chroma collection persists in `chroma_db/`, so indexed documents remain
available after restarting the app. Leave `data/` empty until the dataset is
selected. Gemini provides both the embedding model and the grounded answer
model in this implementation. When using the supplied dataset, keep the three
PDFs in `data/` or upload them through the app.

## Chunk size and overlap rationale

The default chunk size is 1,000 characters with 150 characters of overlap. This
keeps quarterly-results passages small enough for focused retrieval while
retaining nearby context around tables, headings, and sentence boundaries.

## Dataset indexing status

The three supplied HCLTech PDFs were copied into `data/` and visually inspected.
Indexing was attempted with the configured Gemini key, but Gemini returned:
`403 PERMISSION_DENIED — Your project has been denied access`.

Because embeddings could not be created, no dataset chunks were stored and the
10 test questions were not run. This is intentionally recorded as blocked rather
than replaced with hand-written or fabricated answers. A replacement
`GEMINI_API_KEY` from a Gemini-enabled project is required to complete the
dataset run.

## Screenshots

The base upload workspace is available in the app preview. Dataset-specific
answer and refusal screenshots remain pending successful indexing.

## Ten test-question answers

Pending successful Gemini embedding access. The assignment requires these to be
run through the app and recorded with the returned file/page citations; none are
included until that run succeeds.

## What didn't work well

The first ingestion attempt exposed Gemini's maximum 100-request batch limit,
which was corrected by batching embedding requests in groups of 100. The next
attempt reached the provider but was rejected at the project-access level with
HTTP 403 before any vectors could be stored. Retrieval quality and citation
accuracy therefore remain untested on this dataset.