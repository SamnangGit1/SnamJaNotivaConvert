import csv
import os
import sys
import fitz  # PyMuPDF
from docx import Document
from openpyxl import Workbook, load_workbook
from pdf2docx import Converter
from pypdf import PdfReader


def pdf_to_docx(input_path: str, output_path: str) -> None:
    cv = Converter(input_path)
    try:
        cv.convert(output_path)
    finally:
        cv.close()


def pdf_to_txt(input_path: str, output_path: str) -> None:
    reader = PdfReader(input_path)
    text = "\n\n".join(page.extract_text() or "" for page in reader.pages)
    with open(output_path, "w", encoding="utf-8") as f:
        f.write(text)


def pdf_to_xlsx(input_path: str, output_path: str) -> None:
    reader = PdfReader(input_path)
    wb = Workbook()
    ws = wb.active
    ws.title = "Extracted"
    for page_idx, page in enumerate(reader.pages, start=1):
        text = page.extract_text() or ""
        for line in text.splitlines():
            if line.strip():
                ws.append([page_idx, line.strip()])
    wb.save(output_path)


def pdf_to_csv(input_path: str, output_path: str) -> None:
    reader = PdfReader(input_path)
    with open(output_path, "w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["Page", "Text"])
        for page_idx, page in enumerate(reader.pages, start=1):
            text = page.extract_text() or ""
            for line in text.splitlines():
                if line.strip():
                    writer.writerow([page_idx, line.strip()])


def text_to_pdf(input_path: str, output_path: str) -> None:
    with open(input_path, "r", encoding="utf-8", errors="replace") as f:
        text = f.read()
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    y = 50
    for line in text.splitlines():
        if y > 790:
            page = doc.new_page(width=595, height=842)
            y = 50
        page.insert_text((50, y), line[:100], fontsize=11)
        y += 16
    doc.save(output_path)
    doc.close()


def docx_to_pdf(input_path: str, output_path: str) -> None:
    d = Document(input_path)
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    y = 50
    for para in d.paragraphs:
        text = para.text.strip()
        if not text:
            y += 10
            continue
        for i in range(0, len(text), 85):
            if y > 790:
                page = doc.new_page(width=595, height=842)
                y = 50
            page.insert_text((50, y), text[i : i + 85], fontsize=11)
            y += 16
    doc.save(output_path)
    doc.close()


def docx_to_txt(input_path: str, output_path: str) -> None:
    d = Document(input_path)
    with open(output_path, "w", encoding="utf-8") as f:
        f.write("\n".join(p.text for p in d.paragraphs))


def xlsx_to_csv(input_path: str, output_path: str) -> None:
    wb = load_workbook(input_path, data_only=True)
    ws = wb.active
    with open(output_path, "w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        for row in ws.iter_rows(values_only=True):
            writer.writerow(["" if v is None else v for v in row])


def xlsx_to_txt(input_path: str, output_path: str) -> None:
    wb = load_workbook(input_path, data_only=True)
    ws = wb.active
    with open(output_path, "w", encoding="utf-8") as f:
        for row in ws.iter_rows(values_only=True):
            f.write("\t".join("" if v is None else str(v) for v in row) + "\n")


def xlsx_to_pdf(input_path: str, output_path: str) -> None:
    wb = load_workbook(input_path, data_only=True)
    ws = wb.active
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    y = 50
    for row in ws.iter_rows(values_only=True):
        line = " | ".join("" if v is None else str(v) for v in row)
        if y > 790:
            page = doc.new_page(width=595, height=842)
            y = 50
        page.insert_text((40, y), line[:105], fontsize=10)
        y += 15
    doc.save(output_path)
    doc.close()


def text_to_docx(input_path: str, output_path: str) -> None:
    with open(input_path, "r", encoding="utf-8", errors="replace") as f:
        text = f.read()
    d = Document()
    for line in text.splitlines():
        d.add_paragraph(line)
    d.save(output_path)


def csv_to_xlsx(input_path: str, output_path: str) -> None:
    wb = Workbook()
    ws = wb.active
    with open(input_path, "r", encoding="utf-8", errors="replace") as f:
        for row in csv.reader(f):
            ws.append(row)
    wb.save(output_path)


def main() -> None:
    if len(sys.argv) < 4:
        print("Usage: doc_convert.py <input_path> <output_path> <target_ext>", file=sys.stderr)
        sys.exit(1)

    input_path = sys.argv[1]
    output_path = sys.argv[2]
    target_ext = sys.argv[3].lower()
    src_ext = os.path.splitext(input_path)[1].lstrip(".").lower()

    if src_ext == "pdf" and target_ext == "docx":
        pdf_to_docx(input_path, output_path)
    elif src_ext == "pdf" and target_ext == "txt":
        pdf_to_txt(input_path, output_path)
    elif src_ext == "pdf" and target_ext == "xlsx":
        pdf_to_xlsx(input_path, output_path)
    elif src_ext == "pdf" and target_ext == "csv":
        pdf_to_csv(input_path, output_path)
    elif src_ext in ("txt", "csv") and target_ext == "pdf":
        text_to_pdf(input_path, output_path)
    elif src_ext == "docx" and target_ext == "pdf":
        docx_to_pdf(input_path, output_path)
    elif src_ext == "docx" and target_ext == "txt":
        docx_to_txt(input_path, output_path)
    elif src_ext == "xlsx" and target_ext == "pdf":
        xlsx_to_pdf(input_path, output_path)
    elif src_ext == "xlsx" and target_ext == "csv":
        xlsx_to_csv(input_path, output_path)
    elif src_ext == "xlsx" and target_ext == "txt":
        xlsx_to_txt(input_path, output_path)
    elif src_ext in ("txt", "csv") and target_ext == "docx":
        text_to_docx(input_path, output_path)
    elif src_ext == "csv" and target_ext == "xlsx":
        csv_to_xlsx(input_path, output_path)
    else:
        print(f"Unsupported document conversion: {src_ext} -> {target_ext}", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
