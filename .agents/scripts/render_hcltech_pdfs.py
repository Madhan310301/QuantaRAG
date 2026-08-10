from pathlib import Path
import fitz

source = Path('artifacts/finance-rag/data')
out = Path('.agents/outputs/hcltech-pages')
out.mkdir(parents=True, exist_ok=True)
for pdf in sorted(source.glob('*.pdf')):
    doc = fitz.open(pdf)
    print(f'{pdf.name}: {doc.page_count} pages')
    for page_number in sorted({0, min(1, doc.page_count - 1), doc.page_count - 1}):
        page = doc[page_number]
        pix = page.get_pixmap(matrix=fitz.Matrix(1.35, 1.35), alpha=False)
        target = out / f'{pdf.stem}-page-{page_number + 1}.png'
        pix.save(target)
        print(f'  rendered {target}')
