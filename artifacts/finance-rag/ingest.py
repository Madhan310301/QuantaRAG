"""PDF ingestion for the Finance RAG system.

The module is intentionally small and framework-light so it can be used by
Streamlit, FastAPI, or a future CLI without duplicating ingestion behavior.
"""

from __future__ import annotations

import hashlib
import io
import os
from pathlib import Path
from typing import BinaryIO, Iterable

import chromadb
from dotenv import load_dotenv
from google import genai
from pypdf import PdfReader

load_dotenv()

CHUNK_SIZE = 1000
CHUNK_OVERLAP = 150
EMBEDDING_MODEL = "gemini-embedding-001"
COLLECTION_NAME = "finance_documents"
PROJECT_DIR = Path(__file__).resolve().parent
DATA_DIR = PROJECT_DIR / "data"
CHROMA_DIR = PROJECT_DIR / "chroma_db"


def _require_api_key() -> str:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is not configured. Add it to .env before indexing documents."
        )
    return api_key


def _gemini_client() -> genai.Client:
    return genai.Client(api_key=_require_api_key())


def get_collection():
    """Return the persisted Chroma collection, creating it if needed."""

    CHROMA_DIR.mkdir(parents=True, exist_ok=True)
    client = chromadb.PersistentClient(path=str(CHROMA_DIR))
    return client.get_or_create_collection(
        name=COLLECTION_NAME,
        metadata={"embedding_model": EMBEDDING_MODEL},
    )


def _recursive_split(
    text: str,
    chunk_size: int = CHUNK_SIZE,
    chunk_overlap: int = CHUNK_OVERLAP,
) -> list[str]:
    """Split text using paragraph, line, sentence, then character boundaries."""

    if not text or not text.strip():
        return []
    if chunk_size <= chunk_overlap:
        raise ValueError("chunk_size must be larger than chunk_overlap")

    separators = ["\n\n", "\n", ". ", " ", ""]

    def split_with_separator(value: str, separator_index: int) -> list[str]:
        if len(value) <= chunk_size:
            return [value.strip()]
        if separator_index >= len(separators):
            return [
                value[start : start + chunk_size].strip()
                for start in range(0, len(value), chunk_size - chunk_overlap)
                if value[start : start + chunk_size].strip()
            ]

        separator = separators[separator_index]
        pieces = list(value) if separator == "" else value.split(separator)
        if len(pieces) == 1:
            return split_with_separator(value, separator_index + 1)

        chunks: list[str] = []
        current = ""
        for piece in pieces:
            candidate = piece if not current else f"{current}{separator}{piece}"
            if len(candidate) <= chunk_size:
                current = candidate
            else:
                if current.strip():
                    chunks.append(current.strip())
                current = piece
        if current.strip():
            chunks.append(current.strip())

        if any(len(chunk) > chunk_size for chunk in chunks):
            refined: list[str] = []
            for chunk in chunks:
                refined.extend(split_with_separator(chunk, separator_index + 1))
            return refined
        return chunks

    base_chunks = split_with_separator(text.strip(), 0)
    if not base_chunks:
        return []

    overlapped: list[str] = []
    for index, chunk in enumerate(base_chunks):
        prefix = ""
        if index and CHUNK_OVERLAP:
            prefix = base_chunks[index - 1][-chunk_overlap:]
        combined = f"{prefix} {chunk}".strip()
        overlapped.append(combined[: chunk_size + chunk_overlap].strip())
    return overlapped


def _extract_pages(stream: BinaryIO | bytes) -> list[tuple[int, str]]:
    reader = PdfReader(io.BytesIO(stream) if isinstance(stream, bytes) else stream)
    pages: list[tuple[int, str]] = []
    for page_number, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if text:
            pages.append((page_number, text))
    return pages


def _embed(texts: list[str]) -> list[list[float]]:
    client = _gemini_client()
    embeddings: list[list[float]] = []
    for start in range(0, len(texts), 100):
        response = client.models.embed_content(
            model=EMBEDDING_MODEL,
            contents=texts[start : start + 100],
        )
        embeddings.extend(embedding.values for embedding in response.embeddings)
    return embeddings


def ingest_documents(documents: Iterable[tuple[str, bytes]]) -> dict[str, int]:
    """Extract, chunk, embed, and persist one or more ``(name, bytes)`` PDFs."""

    document_list = list(documents)
    if not document_list:
        raise ValueError("Select at least one PDF to index.")

    records: list[tuple[str, int, str]] = []
    processed_files = 0
    for file_name, content in document_list:
        if not file_name.lower().endswith(".pdf"):
            raise ValueError(f"{file_name} is not a PDF.")
        pages = _extract_pages(content)
        if not pages:
            raise ValueError(f"{file_name} contains no extractable text.")
        processed_files += 1
        for page_number, page_text in pages:
            for chunk in _recursive_split(page_text):
                records.append((file_name, page_number, chunk))

    if not records:
        raise ValueError("No text chunks were created from the uploaded PDFs.")

    texts = [record[2] for record in records]
    embeddings = _embed(texts)
    ids = [
        hashlib.sha256(
            f"{file_name}:{page_number}:{chunk}".encode("utf-8")
        ).hexdigest()
        for file_name, page_number, chunk in records
    ]
    collection = get_collection()
    collection.upsert(
        ids=ids,
        documents=texts,
        embeddings=embeddings,
        metadatas=[
            {"file_name": file_name, "page_number": page_number}
            for file_name, page_number, _ in records
        ],
    )
    return {"files": processed_files, "chunks": len(records)}


def ingest_pdf_paths(paths: Iterable[Path]) -> dict[str, int]:
    return ingest_documents(
        (path.name, path.read_bytes())
        for path in paths
    )


def collection_stats() -> dict[str, str | int]:
    collection = get_collection()
    return {
        "collection": COLLECTION_NAME,
        "total_chunks": collection.count(),
        "embedding_model": EMBEDDING_MODEL,
    }


if __name__ == "__main__":
    pdfs = list(DATA_DIR.glob("*.pdf"))
    print(ingest_pdf_paths(pdfs))