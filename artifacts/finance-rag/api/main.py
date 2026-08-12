"""FastAPI backend for the Finance RAG assignment — OpenAI Stack."""

from __future__ import annotations

from typing import Annotated

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from ingest import collection_stats, ingest_documents
from rag import answer_question

app = FastAPI(title="Finance RAG API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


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
    try:
        return ingest_documents(documents)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/ask")
async def ask(request: AskRequest):
    try:
        return answer_question(request.question, top_k=request.top_k)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/stats")
async def stats():
    try:
        return {**collection_stats(), "llm_model": "gpt-4o"}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))