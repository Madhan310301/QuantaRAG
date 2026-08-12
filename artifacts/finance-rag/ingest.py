"""PDF ingestion for the Finance RAG system — OpenAI Stack.

Fulfills stage 1, 2, and 3 criteria:
- Chunk size 1000 characters, overlap 150 characters.
- Quarter label prefixing on chunk text prior to embedding.
- Preserves file_name, page_number, and quarter metadata.
- Batched embedding via OpenAI text-embedding-3-small.
- Deterministic chunk IDs (sha256 of file+page+index) for duplicate-free upserts.
- Disk-persisted ChromaDB collection.
"""

from __future__ import annotations

import hashlib
import io
import os
from pathlib import Path
from typing import BinaryIO, Iterable

import chromadb
from dotenv import load_dotenv
from openai import OpenAI
from pypdf import PdfReader

load_dotenv()

CHUNK_SIZE = 1000
CHUNK_OVERLAP = 150
EMBEDDING_MODEL = "text-embedding-3-small"
COLLECTION_NAME = "finance_documents"
PROJECT_DIR = Path(__file__).resolve().parent
DATA_DIR = PROJECT_DIR / "data"
CHROMA_DIR = PROJECT_DIR / "chroma_db"


def _require_api_key() -> str:
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise RuntimeError(
            "OPENAI_API_KEY is not configured. Add it to .env before indexing documents."
        )
    return api_key


def _openai_client() -> OpenAI:
    return OpenAI(api_key=_require_api_key())


def get_collection():
    """Return the persistent Chroma collection stored on disk."""
    CHROMA_DIR.mkdir(parents=True, exist_ok=True)
    client = chromadb.PersistentClient(path=str(CHROMA_DIR))
    return client.get_or_create_collection(
        name=COLLECTION_NAME,
        metadata={"embedding_model": EMBEDDING_MODEL},
    )


def _get_quarter_label(file_name: str) -> str:
    """Extract clean reporting period / quarter label from file name."""
    fn = file_name.lower()
    if "june-30-2026" in fn or "q1-fy27" in fn or "june 30, 2026" in fn:
        return "Q1 FY27"
    if "q1-fy26" in fn or "q1_fy26" in fn:
        return "Q1 FY26"
    if "q4-fy26" in fn or "q4_fy26" in fn or "annual" in fn:
        return "Q4 & FY26"
    if "q2-fy26" in fn or "q2_fy26" in fn:
        return "Q2 FY26"
    if "q3-fy26" in fn or "q3_fy26" in fn:
        return "Q3 FY26"
    return Path(file_name).stem.replace("-", " ").title()


def _recursive_split(
    text: str,
    chunk_size: int = CHUNK_SIZE,
    chunk_overlap: int = CHUNK_OVERLAP,
) -> list[str]:
    """Split text using paragraph, line, sentence, then character boundaries."""
    if not text or not text.strip():
        return []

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
        if index and chunk_overlap:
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


def _embed(texts: list[str], batch_size: int = 64) -> list[list[float]]:
    """Embed text strings in batches using OpenAI text-embedding-3-small."""
    client = _openai_client()
    embeddings: list[list[float]] = []
    for i in range(0, len(texts), batch_size):
        batch = texts[i : i + batch_size]
        response = client.embeddings.create(model=EMBEDDING_MODEL, input=batch)
        embeddings.extend([item.embedding for item in response.data])
    return embeddings


def ingest_documents(documents: Iterable[tuple[str, bytes]]) -> dict[str, int]:
    """Extract, chunk, prefix with quarter metadata, embed in batches, and upsert to ChromaDB."""
    document_list = list(documents)
    if not document_list:
        raise ValueError("Select at least one PDF to index.")

    records: list[tuple[str, int, str, str, str]] = []  # (file_name, page_number, chunk_text, quarter, prefixed_text)
    processed_files = 0

    for file_name, content in document_list:
        if not file_name.lower().endswith(".pdf"):
            raise ValueError(f"{file_name} is not a PDF.")
        pages = _extract_pages(content)
        if not pages:
            raise ValueError(f"{file_name} contains no extractable text.")
        processed_files += 1
        quarter_label = _get_quarter_label(file_name)

        for page_number, page_text in pages:
            chunks = _recursive_split(page_text)
            for chunk_idx, chunk in enumerate(chunks):
                # Quarter identity prefixing to solve topic vs quarter confusion
                prefixed_text = f"[Document: {file_name} | Period: {quarter_label} | Page {page_number}]\n{chunk}"
                records.append((file_name, page_number, chunk, quarter_label, prefixed_text))

    if not records:
        raise ValueError("No text chunks were created from the uploaded PDFs.")

    # Prepare document texts and stable IDs
    prefixed_texts = [rec[4] for rec in records]
    embeddings = _embed(prefixed_texts)
    
    ids = [
        hashlib.sha256(
            f"{rec[0]}:{rec[1]}:{rec[2]}".encode("utf-8")
        ).hexdigest()
        for rec in records
    ]

    collection = get_collection()
    collection.upsert(
        ids=ids,
        documents=prefixed_texts,
        embeddings=embeddings,
        metadatas=[
            {
                "file_name": rec[0],
                "page_number": rec[1],
                "quarter": rec[3],
            }
            for rec in records
        ],
    )
    
    total_count = collection.count()
    print(f"Ingestion complete: {processed_files} files processed, {len(records)} chunks created. Total collection count: {total_count}")
    return {"files": processed_files, "chunks": len(records), "total_chunks": total_count}


def ingest_pdf_paths(paths: Iterable[Path]) -> dict[str, int]:
    return ingest_documents(
        (path.name, path.read_bytes())
        for path in paths
    )


def _format_size(bytes_count: int) -> str:
    if bytes_count < 1024:
        return f"{bytes_count} B"
    if bytes_count < 1024 * 1024:
        return f"{bytes_count / 1024:.1f} KB"
    return f"{bytes_count / (1024 * 1024):.2f} MB"


def get_indexed_documents() -> list[dict[str, str | int]]:
    """Return unique indexed document file names, quarters, file sizes, and chunk counts from ChromaDB."""
    collection = get_collection()
    if collection.count() == 0:
        return []
    
    data = collection.get(include=["metadatas"])
    metadatas = data.get("metadatas", []) or []
    
    doc_counts: dict[str, dict[str, str | int]] = {}
    for meta in metadatas:
        if not meta or "file_name" not in meta:
            continue
        fname = str(meta["file_name"])
        quarter = str(meta.get("quarter", "Unknown"))
        if fname not in doc_counts:
            # Check physical file size if present in DATA_DIR
            file_path = DATA_DIR / fname
            file_size_str = "N/A"
            if file_path.exists():
                file_size_str = _format_size(file_path.stat().st_size)
            else:
                file_size_str = "Stored in DB"

            doc_counts[fname] = {
                "name": fname,
                "quarter": quarter,
                "size": file_size_str,
                "chunks": 0,
                "status": "indexed",
            }
        doc_counts[fname]["chunks"] = int(doc_counts[fname]["chunks"]) + 1
        
    return list(doc_counts.values())


def collection_stats() -> dict[str, str | int | list]:
    collection = get_collection()
    indexed_docs = get_indexed_documents()
    return {
        "collection": COLLECTION_NAME,
        "total_chunks": collection.count(),
        "embedding_model": EMBEDDING_MODEL,
        "documents": indexed_docs,
    }


if __name__ == "__main__":
    pdfs = list(DATA_DIR.glob("*.pdf"))
    print(ingest_pdf_paths(pdfs))