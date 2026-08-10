---
name: Finance RAG provider choice
description: Current provider decision for the finance RAG dataset implementation.
---

The finance RAG dataset run uses the assignment's required OpenAI models:
`text-embedding-3-small` for vectors and `gpt-4o` for grounded answers.

**Why:** The user supplied an OpenAI key after Gemini project access was denied,
and the assignment explicitly requires the OpenAI stack.

**How to apply:** Read the key from the secure `OPENAI_API_KEY` secret only.
Never put it in source, chat, or committed `.env` files. Keep the model
substitution note out of the README unless the provider changes again.