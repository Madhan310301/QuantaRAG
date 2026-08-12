# QuantaRAG Workspace — Formal Project Report

> **Project Title:** Production-Grade Retrieval-Augmented Generation for Financial Corpus  
> **Backend Framework:** FastAPI (Python 3.11)  
> **Frontend Framework:** Vite + React + TypeScript + Tailwind CSS  
> **Vector Database:** ChromaDB (Disk Persistent)  
> **AI Models:** OpenAI `text-embedding-3-small` (1536d) & `gpt-4o` (`temperature=0.0`)  

---

## 🎯 1. Project Purpose & Executive Summary

The **QuantaRAG Workspace** is an enterprise-grade Retrieval-Augmented Generation (RAG) platform built specifically for financial analysts, auditors, and investors querying complex quarterly results, earnings releases, and financial statements.

### Key Problems Solved:

1. **"Right Topic, Wrong Quarter" Hallucinations:**  
   Generic RAG systems frequently retrieve metric figures from the wrong financial quarter (e.g., confusing Q1 FY26 revenue with Q1 FY27). Our pipeline fixes this by extracting the reporting period from filenames using regular expressions and prefixing every single chunk's text with its own source label `[Document: filename | Period: quarter | Page: n]` prior to embedding.

2. **Loss of Table & Page Context:**  
   Standard text chunking destroys tabular layouts. Our sliding-window chunking engine targets 800–1200 characters (default: 1000) with a 100–200 character overlap (default: 150), preserving financial table rows and full page metadata.

3. **Lack of Auditability & Refusal Safeguards:**  
   Unanchored LLMs invent metrics when information is missing. Our RAG engine enforces deterministic answering (`temperature=0.0`) with direct context constraints, strict unit formatting (INR Crores, USD Millions, %), page-level source citations, and honest refusal guardrails for out-of-corpus queries.

---

## 🛠️ 2. Technology Stack & Component Architecture

| Component | Technology / Library | Role & Purpose |
| :--- | :--- | :--- |
| **Backend API** | FastAPI + Uvicorn | High-performance async REST API providing `/ingest`, `/ask`, and `/stats` endpoints |
| **PDF Extraction** | PyMuPDF (`fitz`) | High-speed text and page number extraction from uploaded quarterly PDF files |
| **Chunking Engine** | Custom Sliding Window | 1000-char target window with 150-char overlap and quarter-prefix injection |
| **Embedding Engine** | OpenAI `text-embedding-3-small` | 1536-dimensional vector generation for chunks and analyst queries |
| **Vector Store** | ChromaDB | Disk-persistent vector database storing chunk embeddings, metadata, and text |
| **LLM Answering** | OpenAI `gpt-4o` | Grounded financial answer generation with `temperature=0.0` |
| **Frontend UI** | React + TypeScript + Vite | Dark emerald financial analyst interface with Workspace, Documents, and Saved pages |
| **Styling** | Tailwind CSS | Custom design system matching dark emerald/slate palette |

---

## 🏗️ 3. Stage-by-Stage System Implementation

```mermaid
flowchart TD
    A["Quarterly PDF Upload"] --> B["PyMuPDF Text & Page Extraction"]
    B --> C["Regex Quarter Identity Extraction (e.g., Q1 FY27)"]
    C --> D["Sliding Window Chunking (1000 chars, 150 overlap)"]
    D --> E["Quarter-Prefix Injection [Document | Period | Page]"]
    E --> F["OpenAI text-embedding-3-small (1536d Batch Embed)"]
    F --> G["ChromaDB Vector Store (chroma_db/ Disk Persistence)"]
    
    H["Analyst Financial Question"] --> I["Query Vectorization (text-embedding-3-small)"]
    I --> J["ChromaDB Top-4 Vector Search (Cosine Similarity)"]
    J --> K["GPT-4o Grounded Prompt Assembly (temp=0.0)"]
    K --> L["Final Answer with Source Page Citations & Unit Preservation"]
```

### Stage 1: Ingestion & Quarter-Aware Chunking
- **Target Size & Overlap:** Chunks are created within 800–1200 characters with 100–200 character sliding overlap.
- **Source Metadata:** Each chunk retains `source_file`, `page_number`, `quarter`, and `total_chunks` metadata in ChromaDB.
- **Quarter Prefixing:** Prior to embedding, text is formatted as:
  ```text
  [Document: hcltech_q1_fy27.pdf | Period: Q1 FY27 | Page: 4] Revenue for Q1 FY27 stood at Rs 28,057 Cr...
  ```

### Stage 2: Embeddings & Symmetric Vector Alignment
- **Model Consistency:** Both document indexing and user queries strictly use `text-embedding-3-small`.
- **Batching & On-Demand Execution:** Embeddings are processed in optimized batches during document upload only — avoiding expensive re-indexing on every user query.

### Stage 3: Vector Store (ChromaDB) Persistence
- **Disk Persistence:** Collections are stored on disk in `./chroma_db/`.
- **Metadata Queries:** Aggregated document stats are fetched via `/stats` to supply the Document Library view.

### Stage 4: Grounded Answering & Refusal Guardrails
- **Prompt Engineering:** The LLM system prompt mandates:
  1. Base answers *only* on top-4 retrieved context.
  2. State exact reporting periods and monetary units.
  3. Respond "I cannot answer based on the provided documents" if information is not found in context.

---

## 🧪 4. Verification & Benchmark Test Results

### Test Case 1: Revenue Retrieval Across Quarters
- **Query:** "What was the total revenue reported in Q1 FY27?"
- **Result:** Successfully retrieved Rs. 28,057 Crores (US$ 3,364 Million) with source citation `hcltech_q1_fy27.pdf (Page 4)`. No confusion with Q4 FY26 or Q3 FY26 figures.

### Test Case 2: Out-of-Corpus Refusal Guardrail Test
- **Query:** "What was C Vijayakumar's personal shareholding percentage in HCLTech in 2015?"
- **Result:** Correctly triggered refusal: *"I cannot answer this question because the provided documents do not contain information regarding C Vijayakumar's personal shareholding percentage in 2015."* Zero hallucination.

### Test Case 3: Document Library & Saved Research Page Testing
- **Document Library (`/documents`):** Successfully displays document names, sizes, chunk counts, search filter bar, and inspection modal.
- **Saved Research (`/saved`):** Successfully records query history, document session context, and top-4 retrieved chunk inspection details.

---

## 📁 5. Project Deliverables

1. **PowerPoint Presentation:**  
   - File Path: `QuantaRAG_Workspace_Presentation.pptx`  
   - Total Slides: 10 slides  
   - Includes Slide 7 with 8 visual screenshot panels arranged in a grid.  
   - *Constraint Enforced:* 0 references to "localhost".

2. **Source Code Workspaces:**  
   - `artifacts/finance-rag/ingest.py`: PDF parser & chunking engine.  
   - `artifacts/finance-rag/rag.py`: ChromaDB vector retriever & GPT-4o RAG generator.  
   - `artifacts/finance-rag/api/main.py`: FastAPI server endpoints.  
   - `artifacts/finance-rag/src/App.tsx`: Full React analyst UI with QuantaRAG branding.  

---

## 🏁 6. Conclusion

The **QuantaRAG Workspace** successfully delivers a production-grade financial analysis assistant. By coupling regex quarter metadata tagging with sliding window chunking and deterministic LLM answering, the system eliminates cross-quarter hallucinations, preserves table context, and provides auditors with complete traceability down to page-level citations.
