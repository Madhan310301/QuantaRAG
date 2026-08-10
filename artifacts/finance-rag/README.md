# Finance RAG

An analyst workspace for uploading quarterly financial-results PDFs, indexing them
with page-aware metadata, and asking plain-English questions with citations.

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
# Add OPENAI_API_KEY to .env
pip install -r requirements.txt
streamlit run app.py
```

Optional API:

```bash
uvicorn api.main:app --reload
```

The Chroma collection persists in `chroma_db/`, so indexed documents remain
available after restarting the app. When using the supplied dataset, keep the three
PDFs in `data/` or upload them through the app.

## Chunk size and overlap rationale

The default chunk size is 1,000 characters with 150 characters of overlap. This
keeps quarterly-results passages small enough for focused retrieval while
retaining nearby context around tables, headings, and sentence boundaries.

## Dataset indexing status

The three supplied HCLTech PDFs were copied into `data/` and visually inspected.
Indexing was attempted with the assignment's required OpenAI stack, but the
configured credential was rejected by OpenAI with HTTP 401
`invalid_api_key`. No chunks were stored and the 10 questions were not run.
Add a valid replacement `OPENAI_API_KEY` and rerun the dataset script.

## Screenshots

The base upload workspace is available in the app preview. Dataset-specific
answer and refusal screenshots remain pending successful indexing.

## Ten test-question answers

Pending a successful run through the retrieval pipeline. No answers or
citations are included until the model returns them from the indexed PDFs.

## What didn't work well

The initial Gemini attempt was blocked by provider-level project access. The
dataset run was then repeated with the assignment's required OpenAI models, but
the configured OpenAI credential was rejected with HTTP 401 before embeddings
could be created.