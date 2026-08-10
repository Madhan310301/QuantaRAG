---
name: Gemini project access
description: Provider access constraint encountered while indexing the finance dataset.
---

The direct Gemini embedding endpoint may return a project-level
`403 PERMISSION_DENIED` with the message that the project has been denied access,
even when `GEMINI_API_KEY` exists and the request is correctly formed.

**Why:** Dataset ingestion depends on embeddings before any answer generation can
run, so a present secret is not enough to establish a usable RAG pipeline.

**How to apply:** Before running a large ingestion, make one small embedding
request with a key from a Gemini-enabled project. If it returns 403, ask for a
replacement key through secure secret input rather than changing retrieval
behavior or inventing dataset answers.