"""Optional FastAPI backend for the Finance RAG assignment."""

from __future__ import annotations

import io
from typing import Annotated

from fastapi import FastAPI, File, UploadFile
from pydantic import BaseModel, Field

from ingest import collection_stats, ingest_documents
from rag import answer_question

app = FastAPI(title="Finance RAG API", version="1.0.0")


class AskRequest(BaseModel):
    question: str = Field(min_length=1)
    top_k: int = Field(default=4, ge=1, le=20)


@app.post("/ingest")
async def ingest(files: Annotated[list[UploadFile], File(...)]):
    documents: list[tuple[str, bytes]] = []
    for file in files:
        if not file.filename:
            continue
        documents.append((file.filename, await file.read()))
    return ingest_documents(documents)


@app.post("/ask")
async def ask(request: AskRequest):
    return answer_question(request.question, top_k=request.top_k)


@app.get("/stats")
async def stats():
    return {**collection_stats(), "llm_model": "gpt-4o"}