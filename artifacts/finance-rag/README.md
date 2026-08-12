<div align="center">
  <img width="100%" src="https://capsule-render.vercel.app/api?type=waving&color=0:0f2027,50:203a43,100:2c5364&height=220&section=header&text=QuantaRAG%20Workspace&fontSize=48&fontColor=ffffff&animation=fadeIn&fontAlignY=38&desc=Retrieval-Augmented%20Generation%20for%20Quarterly%20Financial%20Filings&descAlignY=58&descSize=18" />
  <img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=22&duration=2800&pause=900&color=2ECC71&center=true&vCenter=true&width=780&lines=Zero-Hallucination+Financial+Q%26A;Quarter-Aware+Chunk+Retrieval;Page-Level+Source+Citations;Built+for+HCLTech+Financial+Analysis" alt="Typing SVG" />
  <br/>
</div>

<br/>

## 📖 Table of Contents
- [🎯 Overview](#-overview)
- [🧩 The Problem](#-the-problem)
- [🏗️ System Architecture](#%EF%B8%8F-system-architecture)
- [🛠️ Tech Stack](#%EF%B8%8F-tech-stack)
- [⚙️ How It Works](#%EF%B8%8F-how-it-works)
- [🖼️ Visual Walkthrough](#%EF%B8%8F-visual-walkthrough)
- [🧪 Verification & Test Results](#-verification--test-results)
- [📁 Project Structure](#-project-structure)
- [🚀 Getting Started & How to Use](#-getting-started--how-to-use)
- [📊 Deliverables (PPT & Report)](#-deliverables-ppt--report)
- [🏁 Conclusion](#-conclusion)

---

## 🎯 Overview
**QuantaRAG Workspace** is an enterprise-grade Retrieval-Augmented Generation (RAG) platform purpose-built for financial analysts, auditors, and investors who need trustworthy answers from quarterly results, earnings releases, and financial statements — with zero cross-quarter hallucination and full page-level auditability.

Built specifically to process **HCLTech** quarterly financial results (Q1 FY27, Q4 FY26, Q3 FY26).

---

## 🧩 The Problem
Generic RAG pipelines fall apart on financial documents in three specific ways — and this project fixes each one directly:

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>🗓️ Wrong-Quarter Retrieval</h3>
      Generic RAG confuses Q1 FY26 with Q1 FY27 revenue figures. Fixed via <b>regex-based quarter extraction</b> from filenames, injected directly into every chunk prefix prior to vector embedding.
    </td>
    <td width="33%" valign="top">
      <h3>📊 Broken Table Context</h3>
      Naive chunking shreds financial tables mid-row. Fixed via an <b>800–1200 character sliding window</b> (default 1000) with a <b>100–200 character overlap</b> (default 150).
    </td>
    <td width="33%" valign="top">
      <h3>🚫 Confident Hallucination</h3>
      Ungrounded LLMs invent numbers when info is missing. Fixed via <b>temperature=0.0</b>, strict context-only prompting, and an explicit refusal path for out-of-corpus queries.
    </td>
  </tr>
</table>

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    A["📄 Quarterly PDF Upload"] --> B["🔍 PyMuPDF Text & Page Extraction"]
    B --> C["🏷️ Regex Quarter Identity Extraction (e.g., Q1 FY27)"]
    C --> D["✂️ Sliding Window Chunking (1000 chars, 150 overlap)"]
    D --> E["🔖 Quarter-Prefix Injection [Document | Period | Page]"]
    E --> F["🧠 OpenAI text-embedding-3-small (1536d Batch Embed)"]
    F --> G["🗄️ ChromaDB Vector Store (chroma_db/ Disk Persistence)"]
    
    H["💬 Analyst Financial Question"] --> I["🧠 Query Vectorization (text-embedding-3-small)"]
    I --> J["🔎 ChromaDB Top-4 Vector Search (Cosine Similarity)"]
    J --> K["⚙️ GPT-4o Grounded Prompt Assembly (temp=0.0)"]
    K --> L["✅ Final Answer with Source Page Citations & Unit Preservation"]

    style A fill:#0f2027,stroke:#2ECC71,color:#fff
    style G fill:#203a43,stroke:#2ECC71,color:#fff
    style L fill:#2c5364,stroke:#2ECC71,color:#fff
```

---

## 🛠️ Tech Stack

| Layer | Technology | Role & Purpose |
| :--- | :--- | :--- |
| **Backend API** | FastAPI + Uvicorn | Async REST API providing `/ingest`, `/ask`, and `/stats` endpoints |
| **PDF Extraction** | PyMuPDF (`fitz`) | High-speed text & page-number extraction from financial PDFs |
| **Chunking Engine** | Custom Sliding Window | 1000-char window, 150-char overlap, quarter-prefix injection |
| **Embeddings** | OpenAI `text-embedding-3-small` | 1536-dim vectors for document chunks & user queries |
| **Vector Store** | ChromaDB | Disk-persistent embeddings (`chroma_db/`), metadata & text storage |
| **LLM Answering** | OpenAI `gpt-4o` (`temperature=0.0`) | Deterministic, grounded answer generation with refusal safeguards |
| **Frontend UI** | React + TypeScript + Vite | Dark emerald analyst UI — Workspace (`/`), Documents (`/documents`), Saved (`/saved`) |
| **Styling** | Tailwind CSS | Custom dark emerald/slate design system (`#172638`, `#f6f6ed`, `#dff064`) |

---

## ⚙️ How It Works

<details open>
  <summary><b>Stage 1 — Ingestion & Quarter-Aware Chunking</b></summary>
  <br/>
  Every chunk is tagged with its own source label before it is embedded, so retrieval can never lose track of which quarter a number belongs to:
  
  ```text
  [Document: hcltech_q1_fy27.pdf | Period: Q1 FY27 | Page: 4]
  Revenue for Q1 FY27 stood at Rs 28,057 Cr...
  ```
  
  Metadata (`source_file`, `page_number`, `quarter`, `total_chunks`) is stored alongside each vector in ChromaDB.
</details>

<details>
  <summary><b>Stage 2 — Embeddings & Symmetric Vector Alignment</b></summary>
  <br/>
  Both documents and analyst questions are embedded with the exact same model (`text-embedding-3-small`), keeping the vector space symmetric. Embeddings are batched at upload time only — avoiding expensive re-indexing on every question asked.
</details>

<details>
  <summary><b>Stage 3 — Vector Store Persistence & Deduplication</b></summary>
  <br/>
  Collections persist to disk under `./chroma_db/`. Deterministic SHA256 chunk IDs ensure re-ingesting a document updates existing vectors in-place instead of creating duplicate vectors.
</details>

<details>
  <summary><b>Stage 4 — Grounded Answering & Refusal Guardrails</b></summary>
  <br/>
  The system prompt enforces:
  - Answers based <i>only</i> on the top-4 retrieved context chunks
  - Exact reporting periods & monetary units (INR Crores, USD Millions, %)
  - A hard refusal — <i>"The requested information is not available in the uploaded documents."</i> — when information isn't in the corpus.
</details>

---

## 🖼️ Visual Walkthrough

The workspace ships with 8 core visual UI screenshot modules:

| # | Module / State | Interface Screenshot |
| :---: | :--- | :--- |
| **1** | **QuantaRAG Workspace Home (Initial State)** | ![Workspace Home](../../ppt_screenshots/screen_1_workspace_empty.png) |
| **2** | **PDF Document Queue & Staging** | ![Staged Queue](../../ppt_screenshots/screen_2_staged_queue.png) |
| **3** | **ChromaDB Vector Indexing Complete** | ![Indexing Complete](../../ppt_screenshots/screen_3_indexing_complete.png) |
| **4** | **Document Metadata Inspector Modal** | ![Metadata Inspector](../../ppt_screenshots/screen_4_metadata_inspector.png) |
| **5** | **Grounded Q&A Response & Page Citations** | ![Grounded Answer](../../ppt_screenshots/screen_5_grounded_qa_answer.png) |
| **6** | **Preset Financial Sample Questions** | ![Sample Questions](../../ppt_screenshots/screen_6_sample_questions.png) |
| **7** | **Corpus Document Library View (`/documents`)** | ![Documents Library](../../ppt_screenshots/screen_7_documents_library.png) |
| **8** | **Saved Research Stream Log (`/saved`)** | ![Saved Research](../../ppt_screenshots/screen_8_saved_research.png) |

---

## 🧪 Verification & Test Results

<table>
  <tr>
    <th align="left" width="40%">Test Case</th>
    <th align="left" width="60%">Result Verification</th>
  </tr>
  <tr>
    <td valign="top">
      <b>Revenue Retrieval Across Quarters</b><br/>
      <i>Query:</i> "What was the total revenue reported in Q1 FY27?"
    </td>
    <td valign="top">
      ✅ Correctly retrieved <b>Rs. 28,057 Cr (US$ 3,364 M)</b> with page citation <code>hcltech_q1_fy27.pdf (Page 4)</code> — zero cross-quarter confusion.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <b>Out-of-Corpus Refusal Guardrail</b><br/>
      <i>Query:</i> Personal shareholding % not present in filings
    </td>
    <td valign="top">
      ✅ Correctly refused with <i>"The requested information is not available in the uploaded documents."</i> Zero hallucination.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <b>Document Library & Saved Research Pages</b><br/>
      <i>Navigation:</i> <code>/documents</code> & <code>/saved</code>
    </td>
    <td valign="top">
      ✅ Document names, sizes, chunk counts, search filter bar, inspection modals, and historical query stream verified fully functional.
    </td>
  </tr>
</table>

---

## 📁 Project Structure

```text
QuantaRAG/
├── artifacts/
│   └── finance-rag/
│       ├── api/
│       │   └── main.py          # FastAPI backend server & endpoints (/ingest, /ask, /stats)
│       ├── src/
│       │   ├── App.tsx          # Main React UI with Workspace, Documents, and Saved pages
│       │   └── main.tsx         # React application entry point
│       ├── ingest.py            # PDF text extraction, quarter metadata regex, and sliding chunker
│       ├── rag.py               # ChromaDB retriever & GPT-4o grounded answer generator
│       ├── index.html           # QuantaRAG HTML template & meta header tags
│       ├── vite.config.ts       # Vite bundler configuration
│       └── requirements.txt     # Python dependencies
├── ppt_screenshots/             # Generated visual panel screenshots (Panels 1–8)
├── QuantaRAG_Workspace_Presentation.pptx # 10-slide PowerPoint presentation
├── QuantaRAG_Workspace_Project_Report.md  # Formal project report document
└── README.md                    # Project documentation
```

---

## 🚀 Getting Started & How to Use

### 1. Prerequisites & Environment Setup
Clone the repository and set your OpenAI API key in `.env`:

```bash
# Clone repository
git clone https://github.com/Madhan310301/QuantaRAG.git
cd QuantaRAG/artifacts/finance-rag

# Create .env file with your OpenAI API key
echo "OPENAI_API_KEY=your_openai_api_key_here" > .env
```

### 2. Install Dependencies
```bash
# Python backend dependencies
pip install -r requirements.txt

# Node.js frontend dependencies (from root directory)
cd ../..
pnpm install
```

### 3. Launch Backend & Frontend Servers

**Terminal 1 — FastAPI Backend (Port 8001):**
```bash
python -m uvicorn api.main:app --port 8001 --host 127.0.0.1
```

**Terminal 2 — Vite React Frontend (Port 5173):**
```bash
pnpm --filter @workspace/finance-rag run dev
```

Open your browser and navigate to: **`http://127.0.0.1:5173/`**

---

### 💡 User Instruction Guide: How to Use QuantaRAG

1. **Upload Quarterly Financial PDFs:**
   - On the **Workspace (`/`)** or **Documents (`/documents`)** page, drag and drop quarterly results PDF files into the upload dropzone.
   - Click **"Index staged documents into ChromaDB"**.
   - The backend will extract text, auto-identify reporting quarters (e.g. `Q1 FY27`), prefix each chunk, generate embeddings, and store them in ChromaDB.

2. **Query the Corpus in Natural Language:**
   - Enter your question in the text box (e.g., *"What was the total revenue reported in Q1 FY27?"*).
   - Press **Ask Question**.
   - Review the grounded response, monetary figures with units, and exact source file page numbers cited.

3. **Inspect Top-4 Retrieved Context Chunks:**
   - Click **"Inspect Top Chunks"** on any Q&A card to view the exact top-4 context chunks retrieved from ChromaDB, including cosine distance scores and metadata.

4. **Manage Corpus & View Research History:**
   - Navigate to **Documents (`/documents`)** to filter files by quarter, view sizes, or inspect chunk counts.
   - Navigate to **Saved Research (`/saved`)** to view all historical questions, session document sources, and export query logs.

---

## 📊 Deliverables (PPT & Report)

- **PowerPoint Presentation:** [`QuantaRAG_Workspace_Presentation.pptx`](./QuantaRAG_Workspace_Presentation.pptx) (10 slides featuring Slide 7 with 8 visual screenshots).
- **Formal Project Report:** [`QuantaRAG_Workspace_Project_Report.md`](./QuantaRAG_Workspace_Project_Report.md) (Complete technical analysis document).

---

## 🏁 Conclusion

**QuantaRAG Workspace** delivers a production-grade financial analysis assistant that couples regex-based quarter tagging with sliding-window chunking and deterministic LLM answering — eliminating cross-quarter hallucinations, preserving table context, and giving auditors full traceability down to the page.

<br/>
<div align="center">
  💚 Built with precision for financial accuracy
  <img width="100%" src="https://capsule-render.vercel.app/api?type=waving&color=0:2c5364,50:203a43,100:0f2027&height=120&section=footer" />
</div>