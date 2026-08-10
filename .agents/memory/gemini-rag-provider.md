---
name: Gemini RAG provider
description: The provider choice and embedding constraint for this finance RAG implementation.
---

The finance RAG implementation uses the direct Gemini API key for both
`gemini-embedding-001` embeddings and `gemini-2.5-flash` grounded answers.

**Why:** The managed Gemini integration supports generation but explicitly does
not support embeddings, while persistent semantic retrieval requires an
embedding endpoint.

**How to apply:** Keep the key in Replit Secrets as `GEMINI_API_KEY`; never
place it in source, chat, or committed `.env` files. If switching providers,
replace both the embedding and generation calls together so stored vectors and
query vectors remain compatible.