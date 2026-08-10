# Finance RAG

An analyst workspace for uploading quarterly financial-results PDFs, indexing them
with page-aware metadata, and asking plain-English questions with citations.

## Chosen company + PDF links

_Placeholder: add the company and source PDF links after selecting the dataset._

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
model in this implementation.

## Chunk size and overlap rationale

The default chunk size is 1,000 characters with 150 characters of overlap. This
keeps quarterly-results passages small enough for focused retrieval while
retaining nearby context around tables, headings, and sentence boundaries.

## Screenshots

_Placeholder: add screenshots after the app is exercised with the selected PDFs._

## Ten test-question answers

_Placeholder: add the ten dataset-specific questions and answers in the follow-up
assignment._

## What didn't work well

_Placeholder: record retrieval misses, extraction problems, or citation issues
after testing with real quarterly-results PDFs._