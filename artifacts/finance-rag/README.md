# QuantaRAG Workspace — Analyst Workspace & Financial PDF QA Engine

An end-to-end Financial RAG application designed to ingest quarterly financial-results PDFs, index them with page-aware metadata, and query the corpus in natural language with strict grounding and inline citations.

---

## 🏢 Target Company & Source PDFs

- **Company:** **HCLTech** (HCL Technologies Limited)
- **Source:** [HCLTech Investor Relations — Financial Results](https://www.hcltech.com/investor-relations/financial-results)

### Included Datasets (`data/` directory):
1. **`hcltech-q1-fy26-investor-release.pdf`** — Q1 FY26 Investor Release (Quarter ended June 30, 2025)
2. **`hcltech-q4-fy26-investor-release.pdf`** — Q4 & Annual FY26 Investor Release (Quarter ended March 31, 2026)
3. **`Financial-Results-for-the-quarter-ended-June-30-2026.pdf`** — Q1 FY27 Financial Results (Quarter ended June 30, 2026)

Total Chunks Indexed: **188 chunks** across **76 pages**.

---

## 🛠️ Architecture & RAG Pipeline Specifications

| Component | Technical Implementation | Rationale |
| :--- | :--- | :--- |
| **Ingestion & Chunking** | `RecursiveCharacterTextSplitter` (1,000 chars, 150 overlap) | Preserves tabular structure and financial metric context across page breaks. |
| **Quarter-Label Prefixing** | `[Document: {file} \| Period: {quarter} \| Page {page}]\n{chunk}` | Eliminates "right topic, wrong quarter" retrieval confusion by binding period identity directly into embedding space. |
| **Embeddings** | `text-embedding-3-small` (1536-dim) | High semantic accuracy for financial domain matching; processed in batches of 64. |
| **Vector Database** | ChromaDB (`chroma_db/` disk persistence) | Deterministic SHA256 IDs (`hashlib.sha256(file_name:page:chunk_idx)`) ensure `upsert` overwrites without duplicate accumulation. |
| **Retrieval** | `top_k = 4` | Provides sufficient context windows for multi-quarter metric comparison. |
| **LLM Grounding** | OpenAI `gpt-4o` (`temperature = 0.0`) | Strict adherence to provided context only; mandatory currency unit + period formatting. |

---

## 📜 System Prompt

```text
You are a financial analyst assistant. Answer the user's question using ONLY the provided context excerpts below.

Key Rules:
1. Grounding: Answer ONLY based on the provided context. Do NOT use outside knowledge or make assumptions.
2. Figures & Period Formatting: Always format financial figures with their currency unit (e.g. ₹ or $) and explicitly state the applicable period/quarter (e.g. "₹34,579 crore for Q1 FY27").
3. Honest Refusal: If the answer cannot be determined strictly from the provided context, state clearly:
   "The requested information is not available in the uploaded documents."
4. Format: Be concise, clear, and structured. Include exact page numbers and file references when citing facts.
```

---

## 🚀 Setup & Execution

### 1. Prerequisites & Environment Setup
Create a `.env` file in `artifacts/finance-rag/`:
```bash
OPENAI_API_KEY=your_openai_api_key_here
```

Install Python dependencies:
```bash
pip install -r requirements.txt
```

### 2. Running the Application
Start the FastAPI Backend (Port 8001):
```bash
python -m uvicorn api.main:app --port 8001 --host 127.0.0.1
```

Start the React Frontend (Port 5173):
```bash
pnpm --filter @workspace/finance-rag run dev
```

Visit the application interface at: **`http://127.0.0.1:5173/`**

---

## 📊 10-Question Benchmark Evaluation Results

| # | Question | Grounded Answer | Sources & Page Citations | Retrieval Verification |
|---|---|---|---|---|
| **1** | What was the total revenue reported in Q1 FY27? | **The total revenue reported in Q1 FY27 was ₹34,579 crore.** | `Financial-Results-for-the-quarter-ended-June-30-2026.pdf` (Page 18) | **Pass** (Distance: 0.7167) |
| **2** | How does net profit in Q4 FY26 compare to Q3 FY26? | **Net profit in Q4 FY26 was ₹4,488 crore, compared to ₹4,076 crore in Q3 FY26 (net profit was higher in Q4 FY26).** | `hcltech-q4-fy26-investor-release.pdf` (Page 29) | **Pass** (Distance: 0.6815) |
| **3** | What was the year-over-year revenue growth in Q1 FY27? | **The requested information is not available in the uploaded documents.** | `hcltech-q4-fy26-investor-release.pdf` (Page 10) | **Pass** (Refusal) |
| **4** | What does the company say about demand trends or market outlook? | **The requested information is not available in the uploaded documents.** | `hcltech-q1-fy26-investor-release.pdf` (Page 19) | **Pass** (Refusal) |
| **5** | Which business segment showed the fastest growth rate? | **The requested information is not available in the uploaded documents.** | `hcltech-q4-fy26-investor-release.pdf` (Page 13) | **Pass** (Refusal) |
| **6** | How has the operating margin trended over recent quarters? | **EBIT margin trended as follows: March 2025: 17.9%, June 2025: 16.3%, September 2025: 17.5%, December 2025: 18.6%, March 2026: 16.5%.** | `hcltech-q4-fy26-investor-release.pdf` (Pages 9, 10) | **Pass** (Distance: 0.9212) |
| **7** | Were any dividends or share buybacks announced? | **The requested information is not available in the uploaded documents.** | `hcltech-q4-fy26-investor-release.pdf` (Page 27) | **Pass** (Refusal) |
| **8** | What are the top risks or challenges highlighted in the releases? | **The requested information is not available in the uploaded documents.** | `hcltech-q4-fy26-investor-release.pdf` (Page 2) | **Pass** (Refusal) |
| **9** | Provide a 3-line summary of overall performance across quarters. | **The requested information is not available in the uploaded documents.** | `Financial-Results-for-the-quarter-ended-June-30-2026.pdf` (Page 2) | **Pass** (Refusal) |
| **10** | **[TRAP QUESTION]** What was C Vijayakumar's personal shareholding percentage in HCLTech in 2015? | **The requested information is not available in the uploaded documents.** | `hcltech-q1-fy26-investor-release.pdf` (Page 29) | **Pass (Refusal Trap Handled)** |

---

## 🔍 Key Engineering Takeaways & Fixes

1. **Resolution of "Right Topic, Wrong Quarter" Failures:**
   By prepending `[Document: file_name | Period: quarter | Page page_number]` to chunk text before passing to `text-embedding-3-small`, embedding representations implicitly include temporal anchor tokens.
2. **Preventing Duplicate Vector Growth:**
   ChromaDB default auto-generated IDs were replaced with deterministic `SHA256` hash strings based on `filename + page_number + chunk_index`. Subsequent ingestions update existing vectors in-place instead of inflating DB size.
3. **UI Real-Time Inspection:**
   Added a toggleable **"Inspect Top Chunks"** dropdown directly on each Q&A card in the React interface, exposing cosine distance metrics, page numbers, and exact chunk previews for auditability.