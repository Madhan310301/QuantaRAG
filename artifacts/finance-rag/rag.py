"""Retrieval and grounded answer generation for Finance RAG — OpenAI GPT-4o.

Fulfills stage 4, 5, 6, and 7 criteria:
- top_k defaults to 4.
- Exposes inspectable retrieved chunks (file, page, distance, content snippet).
- Grounding prompt with explicit rules: context-only, unit+period formatting (e.g. ₹X crore for Q1 FY27), and honest refusal.
- Temperature = 0.0 for deterministic factual answers.
- Precise page-level source citations.
"""

from __future__ import annotations

import logging
import os
from typing import Any

from dotenv import load_dotenv
from openai import OpenAI

from ingest import EMBEDDING_MODEL, get_collection

load_dotenv()

LLM_MODEL = "gpt-4o"
DEFAULT_TOP_K = 4

SYSTEM_PROMPT = """You are a senior financial analyst and research assistant.
Answer the user's question using ONLY the provided document context below.

CRITICAL INSTRUCTIONS:
1. If the provided context does not contain enough information to answer the question, state plainly: "The requested information is not available in the uploaded documents." Do not guess, speculate, fabricate, or use outside training knowledge.
2. Always report financial figures with their full currency unit and reporting period (e.g., "₹43,116 crore for Q1 FY27", "$3,545 million for Q1 FY26").
3. Ensure figures match the exact quarter and year requested in the user's question.
4. Base every fact, table value, and claim strictly on the retrieved context passages."""

logger = logging.getLogger(__name__)


def _openai_client() -> OpenAI:
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise RuntimeError(
            "OPENAI_API_KEY is not configured. Add it to .env before asking questions."
        )
    return OpenAI(api_key=api_key)


def answer_question(question: str, top_k: int = DEFAULT_TOP_K) -> dict[str, Any]:
    """Retrieve top_k nearest chunks and generate a grounded answer with page citations."""
    question = question.strip()
    if not question:
        raise ValueError("Enter a question before submitting.")

    collection = get_collection()
    if collection.count() == 0:
        return {
            "answer": "The requested information is not available in the uploaded documents because no documents have been indexed yet.",
            "sources": [],
            "retrieved_chunks": [],
        }

    client = _openai_client()

    # Embed incoming question with text-embedding-3-small (matching indexing model)
    query_embedding = client.embeddings.create(
        model=EMBEDDING_MODEL,
        input=[question],
    ).data[0].embedding

    # Vector search in Chroma
    results = collection.query(
        query_embeddings=[query_embedding],
        n_results=max(1, min(top_k, 20)),
        include=["documents", "metadatas", "distances"],
    )

    documents = results.get("documents", [[]])[0]
    metadatas = results.get("metadatas", [[]])[0]
    distances = results.get("distances", [[]])[0]

    context_parts: list[str] = []
    sources: list[dict[str, str | int]] = []
    seen_sources: set[tuple[str, int]] = set()
    retrieved_chunks: list[dict[str, Any]] = []

    for index, (document, metadata) in enumerate(zip(documents, metadatas)):
        file_name = str((metadata or {}).get("file_name", "Unknown file"))
        page_number = int((metadata or {}).get("page_number", 0))
        quarter = str((metadata or {}).get("quarter", "Unknown period"))
        dist = float(distances[index]) if index < len(distances) else 0.0

        context_parts.append(
            f"[Passage {index + 1} | File: {file_name} | Period: {quarter} | Page {page_number}]\n{document}"
        )

        retrieved_chunks.append({
            "index": index + 1,
            "file_name": file_name,
            "page_number": page_number,
            "quarter": quarter,
            "distance": round(dist, 4),
            "text": document,
        })

        source_key = (file_name, page_number)
        if source_key not in seen_sources:
            sources.append({
                "file": file_name,
                "page": page_number,
                "quarter": quarter,
            })
            seen_sources.add(source_key)

        logger.info(
            "Retrieved passage %s: %s (Page %s, Period %s, Distance %.4f)",
            index + 1,
            file_name,
            page_number,
            quarter,
            dist,
        )

    context = "\n\n".join(context_parts)

    # GPT-4o with temperature = 0.0 for strict deterministic grounding
    response = client.chat.completions.create(
        model=LLM_MODEL,
        temperature=0.0,
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {
                "role": "user",
                "content": f"Context:\n{context}\n\nQuestion: {question}",
            },
        ],
    )

    answer = response.choices[0].message.content or (
        "The requested information is not available in the uploaded documents."
    )

    return {
        "answer": answer,
        "sources": sources,
        "retrieved_chunks": retrieved_chunks,
    }