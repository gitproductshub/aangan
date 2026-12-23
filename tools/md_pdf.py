"""Turns a simple Markdown file into a PDF (owner guide, common checklist).

Usage: python3 tools/md_pdf.py <input.md> <output.pdf>
Supported: # / ## / ### headings, paragraphs, "- " bullets (2 spaces = one level deeper), "- [ ]" / "- [x]" check
items, "1. " numbered items, pipe tables, ![caption](relative/image.png), **bold**, `code`, "---" page break.
Text must be Latin script (the PDF font has no Devanagari / Gujarati); emoji are replaced by words.
"""
import html
import os
import re
import sys

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    Image,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

BRAND = colors.HexColor("#00838F")
INK = colors.HexColor("#111A1E")
MUTED = colors.HexColor("#5F6F76")
LINE = colors.HexColor("#E3EAEE")
EMOJI = {"✅": "[Ban gaya]", "🔄": "[Chal raha]", "⏳": "[Baaki]", "⚠️": "[Dhyan]", "→": "->", "—": "-", "–": "-"}


def inline(text: str) -> str:
    for k, v in EMOJI.items():
        text = text.replace(k, v)
    text = html.escape(text, quote=False)
    text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)
    text = re.sub(r"`(.+?)`", r'<font face="Courier">\1</font>', text)
    text = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)", r'<link href="\2" color="#00838F">\1</link>', text)
    return text


def build(md_path: str, out_path: str) -> None:
    base = getSampleStyleSheet()
    st = {
        "h1": ParagraphStyle("h1", parent=base["Title"], textColor=BRAND, fontSize=22, leading=27, alignment=0),
        "h2": ParagraphStyle("h2", parent=base["Heading2"], textColor=BRAND, fontSize=15, leading=19, spaceBefore=12, spaceAfter=4, keepWithNext=1),
        "h3": ParagraphStyle("h3", parent=base["Heading3"], textColor=INK, fontSize=12, leading=15, spaceBefore=8, spaceAfter=2, keepWithNext=1),
        "p": ParagraphStyle("p", parent=base["Normal"], textColor=INK, fontSize=10.5, leading=15, spaceAfter=4),
        "cap": ParagraphStyle("cap", parent=base["Normal"], textColor=MUTED, fontSize=9, leading=12, spaceAfter=6),
        "cell": ParagraphStyle("cell", parent=base["Normal"], textColor=INK, fontSize=9.5, leading=12),
    }
    width = A4[0] - 40 * mm
    folder = os.path.dirname(os.path.abspath(md_path))
    story = []
    lines = open(md_path, encoding="utf-8").read().split("\n")
    i = 0
    para: list[str] = []

    def flush() -> None:
        if para:
            story.append(Paragraph(inline(" ".join(para)), st["p"]))
            para.clear()

    while i < len(lines):
        raw = lines[i]
        line = raw.rstrip()
        stripped = line.strip()
        if not stripped:
            flush()
            i += 1
            continue
        if stripped == "---":
            flush()
            story.append(PageBreak())
            i += 1
            continue
        m = re.match(r"^(#{1,3}) (.*)$", stripped)
        if m:
            flush()
            story.append(Paragraph(inline(m.group(2)), st["h" + str(len(m.group(1)))]))
            i += 1
            continue
        m = re.match(r"^!\[(.*?)\]\((.+?)\)$", stripped)
        if m:
            flush()
            img = Image(os.path.join(folder, m.group(2)))
            scale = min(width / img.imageWidth, (115 * mm) / img.imageHeight, 1.0 if img.imageWidth < width else 9)
            img.drawWidth, img.drawHeight = img.imageWidth * scale, img.imageHeight * scale
            story += [Spacer(1, 2 * mm), img, Paragraph(inline(m.group(1)), st["cap"])]
            i += 1
            continue
        if stripped.startswith("|"):
            flush()
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-{3,}:?", c) for c in cells):
                    rows.append([Paragraph(inline(c), st["cell"]) for c in cells])
                i += 1
            table = Table(rows, colWidths=[width / len(rows[0])] * len(rows[0]), repeatRows=1)
            table.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E0F7FA")),
                        ("GRID", (0, 0), (-1, -1), 0.5, LINE),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("TOPPADDING", (0, 0), (-1, -1), 4),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ]
                )
            )
            story += [table, Spacer(1, 3 * mm)]
            continue
        m = re.match(r"^(\s*)(- \[( |x)\] |- |\d+\. )(.*)$", line)
        if m:
            flush()
            depth = len(m.group(1)) // 2
            marker = m.group(2)
            if marker.startswith("- ["):
                bullet = "[x]" if m.group(3) == "x" else "[ ]"
            elif marker.startswith("- "):
                bullet = "•" if depth == 0 else "–"
            else:
                bullet = marker.strip()
            text = m.group(4)
            # Continuation lines (indented, not a new item) belong to this item.
            while i + 1 < len(lines) and re.match(r"^\s{2,}\S", lines[i + 1]) and not re.match(r"^\s*(- |\d+\. )", lines[i + 1]):
                i += 1
                text += " " + lines[i].strip()
            style = ParagraphStyle("li", parent=st["p"], leftIndent=14 + depth * 14, bulletIndent=2 + depth * 14, spaceAfter=2)
            story.append(Paragraph(inline(text), style, bulletText=bullet))
            i += 1
            continue
        para.append(stripped)
        i += 1
    flush()

    def footer(canvas, doc):
        canvas.saveState()
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(MUTED)
        canvas.drawRightString(A4[0] - 20 * mm, 10 * mm, f"Page {doc.page}")
        canvas.restoreState()

    title = next((l[2:] for l in lines if l.startswith("# ")), "Document")
    SimpleDocTemplate(
        out_path, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm, bottomMargin=18 * mm, title=title
    ).build(story, onFirstPage=footer, onLaterPages=footer)


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
