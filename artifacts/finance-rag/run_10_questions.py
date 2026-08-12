"""Run and evaluate all 10 assignment test questions against the RAG pipeline."""

import json
from pathlib import Path
from rag import answer_question
from ingest import get_collection, ingest_pdf_paths, DATA_DIR

def main():
    print("=== Re-building Index from PDF files in data/ ===")
    pdfs = list(DATA_DIR.glob("*.pdf"))
    print(f"Found {len(pdfs)} PDFs: {[p.name for p in pdfs]}")
    ingest_result = ingest_pdf_paths(pdfs)
    print(f"Ingestion result: {ingest_result}")

    questions = [
        ("1. Total Revenue (Q1 FY27)", "What was the total revenue reported in Q1 FY27?"),
        ("2. Net Profit Comparison (Q4 FY26 vs Q3 FY26)", "How does net profit in Q4 FY26 compare to Q3 FY26?"),
        ("3. YoY Revenue Growth (Q1 FY27)", "What was the year-over-year revenue growth in Q1 FY27?"),
        ("4. Demand Trends & Outlook", "What does the company say about demand trends or market outlook?"),
        ("5. Fastest Growing Segment", "Which business segment showed the fastest growth rate?"),
        ("6. Operating Margin Trend", "How has the operating margin trended over recent quarters?"),
        ("7. Dividends / Buybacks", "Were any dividends or share buybacks announced?"),
        ("8. Top Risks & Challenges", "What are the top risks or challenges highlighted in the releases?"),
        ("9. 3-Line Summary", "Provide a 3-line summary of overall performance across quarters."),
        ("10. Trap Question (Refusal Test)", "What was C Vijayakumar's personal shareholding percentage in HCLTech in 2015?"),
    ]

    results = []
    print("\n" + "="*80)
    print("RUNNING ALL 10 ASSIGNMENT TEST QUESTIONS")
    print("="*80 + "\n")

    for label, q in questions:
        print(f"\n--- Question: {label} ---")
        print(f"Q: {q}")
        res = answer_question(q, top_k=4)
        answer = res["answer"]
        sources = res["sources"]
        chunks = res["retrieved_chunks"]

        print(f"A: {answer}\n")
        print(f"Sources ({len(sources)}):")
        for s in sources:
            print(f"  - {s['file']} (Page {s['page']}, {s.get('quarter', '')})")
        
        print("\nTop Retrieved Chunks (Distance & Preview):")
        for c in chunks:
            text_snippet = c['text'].replace('\n', ' ')[:120] + '...'
            print(f"  [{c['file_name']} p.{c['page_number']} | Dist: {c['distance']}] {text_snippet}")

        results.append({
            "label": label,
            "question": q,
            "answer": answer,
            "sources": sources,
            "chunks": chunks
        })

    # Save output to JSON for report generation
    out_file = Path("test_results_10_questions.json")
    out_file.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(f"\nSaved all results to {out_file.resolve()}")

if __name__ == "__main__":
    main()
