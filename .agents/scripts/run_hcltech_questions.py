import json
import sys
from pathlib import Path

sys.path.insert(0, 'artifacts/finance-rag')
from ingest import ingest_pdf_paths, collection_stats
from rag import answer_question

questions = [
    "What was HCLTech's revenue in the most recent quarter, and how does it compare QoQ and YoY?",
    "What was the EBIT margin for the most recent quarter?",
    "What was the net income (PAT) for the most recent quarter?",
    "How did HCLTech's Services revenue perform in constant currency terms?",
    "What was HCLSoftware's revenue and ARR trend across the quarters provided?",
    "What was the company's ROIC (return on invested capital) and how did it change YoY?",
    "What was the dividend declared, and what was the payout ratio for the year (if stated)?",
    "Summarize net-new bookings for the most recent quarter — is a specific figure given?",
    "What was HCLTech's headcount attrition rate last quarter?",
    "What is HCLTech's stock price target set by analysts?",
]

data_dir = Path('artifacts/finance-rag/data')
pdfs = sorted(data_dir.glob('*.pdf'))
summary = ingest_pdf_paths(pdfs)
results = []
for number, question in enumerate(questions, start=1):
    result = answer_question(question, top_k=5)
    results.append({"number": number, "question": question, **result})
output = {"ingestion": summary, "stats": collection_stats(), "questions": results}
Path('.agents/outputs/hcltech_answers.json').write_text(json.dumps(output, indent=2), encoding='utf-8')
print(json.dumps(output, indent=2, ensure_ascii=False))
