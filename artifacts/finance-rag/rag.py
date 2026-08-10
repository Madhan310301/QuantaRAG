"""Retrieval and grounded answer generation for Finance RAG."""

from __future__ import annotations

import logging
import os
from typing import Any

from dotenv import load_dotenv
from google import genai
from google.genai import types

from ingest import EMBEDDING_MODEL, get_collection

load_dotenv()

LLM_MODEL = "gemini-2.5-flash"
TOP_K = 5
SYSTEM_PROMPT = """Answer only from the context provided below. If the context does not contain
the answer, reply that the information is not available in the uploaded
documents. Do not use outside knowledge. Do not guess or fabricate numbers."""

logger = logging.getLogger(__name__)


def _gemini_client() -> genai.Client:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is not configured. Add it to .env before asking questions."
        )
    return genai.Client(api_key=api_key)


def answer_question(question: str, top_k: int = TOP_K) -> dict[str, Any]:
    """Retrieve the nearest chunks and answer with unique file/page citations."""

    question = question.strip()
    if not question:
        raise ValueError("Enter a question before submitting.")

    collection = get_collection()
    if collection.count() == 0:
        return {
            "answer": "The information is not available in the uploaded documents because no documents have been indexed yet.",
            "sources": [],
        }

    client = _gemini_client()
    query_embedding = client.models.embed_content(
        model=EMBEDDING_MODEL,
        contents=question,
    ).embeddings[0].values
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
    for index, (document, metadata) in enumerate(zip(documents, metadatas)):
        file_name = str((metadata or {}).get("file_name", "Unknown file"))
        page_number = int((metadata or {}).get("page_number", 0))
        context_parts.append(
            f"[Source {index + 1}: {file_name}, page {page_number}]\n{document}"
        )
        source_key = (file_name, page_number)
        if source_key not in seen_sources:
            sources.append({"file": file_name, "page": page_number})
            seen_sources.add(source_key)
        logger.info(
            "Retrieved chunk %s from %s page %s (distance=%s)",
            index + 1,
            file_name,
            page_number,
            distances[index] if index < len(distances) else "unknown",
        )

    context = "\n\n".join(context_parts)
    response = client.models.generate_content(
        model=LLM_MODEL,
        contents=f"Context:\n{context}\n\nQuestion: {question}",
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            temperature=0.1,
        ),
    )
    answer = response.text or (
        "The information is not available in the uploaded documents."
    )
    return {"answer": answer, "sources": sources}