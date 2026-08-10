"""Streamlit interface for the Finance RAG assignment."""

from __future__ import annotations

import os
from pathlib import Path

import streamlit as st
from dotenv import load_dotenv

from ingest import collection_stats, ingest_documents
from rag import answer_question

load_dotenv()

st.set_page_config(
    page_title="Finance RAG",
    page_icon="",
    layout="wide",
    initial_sidebar_state="expanded",
)

st.title("Finance RAG")
st.caption("Upload quarterly results, index the source material, and ask grounded questions with page-level citations.")

with st.sidebar:
    st.header("Document index")
    uploads = st.file_uploader(
        "Quarterly results PDFs",
        type=["pdf"],
        accept_multiple_files=True,
        help="PDF text is extracted with page numbers preserved for citations.",
    )
    if st.button("Index selected files", type="primary", use_container_width=True):
        if not uploads:
            st.warning("Select at least one PDF first.")
        elif not os.getenv("OPENAI_API_KEY"):
            st.error("OPENAI_API_KEY is missing. Add it to .env to enable indexing.")
        else:
            try:
                summary = ingest_documents(
                    (upload.name, upload.getvalue()) for upload in uploads
                )
                st.success(
                    f"{summary['files']} files processed, {summary['chunks']} chunks stored."
                )
            except Exception as error:
                st.error(str(error))

    st.divider()
    st.subheader("Persistence")
    try:
        stats = collection_stats()
        st.metric("Indexed chunks", stats["total_chunks"])
        st.caption(f"Collection: `{stats['collection']}`")
    except Exception as error:
        st.caption(f"Index status unavailable: {error}")

st.subheader("Ask the research desk")
question = st.text_area(
    "Question",
    placeholder="What was the change in operating margin compared with the prior quarter?",
    height=110,
    label_visibility="collapsed",
)
if st.button("Ask question", type="primary"):
    if not question.strip():
        st.warning("Enter a question first.")
    else:
        try:
            result = answer_question(question)
            st.markdown("### Answer")
            st.write(result["answer"])
            with st.expander("Sources", expanded=True):
                if result["sources"]:
                    for source in result["sources"]:
                        st.write(f"{source['file']} — page {source['page']}")
                else:
                    st.caption("No source pages were returned.")
        except Exception as error:
            st.error(str(error))

st.divider()
st.caption(
    "Grounding policy: answers come only from retrieved document context. "
    "If the documents do not contain the answer, Finance RAG says so."
)