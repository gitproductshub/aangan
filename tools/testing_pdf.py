"""Builds a Testing PDF (CLAUDE.md section 9) from a small JSON file.

Usage: python3 tools/testing_pdf.py <content.json> <output.pdf>
JSON keys: title, date, phase, sections: [{heading, paragraphs: [str], bullets: [str], images: [[path, caption]]}]
"""
import json
import sys

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image, ListFlowable, ListItem, Paragraph, SimpleDocTemplate, Spacer

BRAND = colors.HexColor("#00838F")
INK = colors.HexColor("#111A1E")


def build(content_path: str, out_path: str) -> None:
    with open(content_path, encoding="utf-8") as f:
        data = json.load(f)

    base = getSampleStyleSheet()
    title = ParagraphStyle("t", parent=base["Title"], textColor=BRAND, fontSize=22, leading=26)
    sub = ParagraphStyle("s", parent=base["Normal"], textColor=colors.HexColor("#5F6F76"), fontSize=10)
    h = ParagraphStyle("h", parent=base["Heading2"], textColor=BRAND, spaceBefore=10, spaceAfter=4)
    body = ParagraphStyle("b", parent=base["Normal"], textColor=INK, fontSize=10.5, leading=15)
    cap = ParagraphStyle("c", parent=body, fontSize=9, textColor=colors.HexColor("#5F6F76"))

    story = [
        Paragraph(data["title"], title),
        Paragraph(f'{data["date"]} | {data["phase"]}', sub),
        Spacer(1, 6 * mm),
    ]
    width = A4[0] - 40 * mm
    for section in data["sections"]:
        story.append(Paragraph(section["heading"], h))
        for p in section.get("paragraphs", []):
            story.append(Paragraph(p, body))
            story.append(Spacer(1, 2 * mm))
        if section.get("bullets"):
            story.append(
                ListFlowable(
                    [ListItem(Paragraph(b, body), leftIndent=12) for b in section["bullets"]],
                    bulletType="bullet",
                    start="•",
                    leftIndent=12,
                )
            )
        for path, caption in section.get("images", []):
            img = Image(path)
            scale = min(width / img.imageWidth, (110 * mm) / img.imageHeight)
            img.drawWidth, img.drawHeight = img.imageWidth * scale, img.imageHeight * scale
            story += [Spacer(1, 3 * mm), img, Paragraph(caption, cap)]

    SimpleDocTemplate(
        out_path, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm,
        topMargin=18 * mm, bottomMargin=18 * mm, title=data["title"],
    ).build(story)


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
