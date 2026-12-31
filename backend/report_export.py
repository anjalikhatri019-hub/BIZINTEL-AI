"""Create a local PDF summary; all text is escaped before layout."""
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape
from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak

router = APIRouter(prefix="/api")
font = "Helvetica"
font_file = next((p for p in (Path("C:/Windows/Fonts/segoeui.ttf"),
                 Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")) if p.exists()), Path("/missing-font"))
if font_file.exists():
    pdfmetrics.registerFont(TTFont("BizintelUI", str(font_file)))
    font = "BizintelUI"


@router.post("/export")
def export_pdf(body: dict):
    tables = body.get("tables")
    if not isinstance(tables, dict) or any(name not in tables for name in ("Summary", "Forecast", "Quality")):
        raise HTTPException(400, "Report sections are missing.")
    section_names = [name for name in ("Summary", "Forecast", "Scenarios", "Accuracy", "Quality") if name in tables]
    for name in section_names:
        rows = tables[name]
        if (not isinstance(rows, list) or not 1 <= len(rows) <= 250
                or any(not isinstance(row, list) or not 1 <= len(row) <= 6
                       or any(v is not None and not isinstance(v, (str, float, int, bool)) for v in row) for row in rows)):
            raise HTTPException(400, "Invalid report table.")
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name="ReportCell", fontName=font, fontSize=9, leading=13, textColor=colors.HexColor("#14213a")))
    styles.add(ParagraphStyle(name="ReportTitle", fontName=font, fontSize=23, leading=29, textColor=colors.HexColor("#244bcc"), spaceAfter=14))
    styles.add(ParagraphStyle(name="ReportHeading", fontName=font, fontSize=15, leading=20, textColor=colors.HexColor("#18336a"), spaceAfter=10))
    def paragraph(value):
        if isinstance(value, float):
            value = f"{value:,.2f}"
        return Paragraph(escape(str(value if value is not None else "Not validated")[:1500]), styles["ReportCell"])
    story = [Paragraph("BIZINTEL AI", styles["ReportTitle"]), Paragraph("Business analytics report", styles["ReportHeading"])]
    for index, name in enumerate(section_names):
        if index: story.append(PageBreak())
        story.append(Paragraph(name, styles["ReportHeading"]))
        rows = tables[name]
        columns = max(len(row) for row in rows)
        width = A4[0] - 80
        widths = [150, width - 150] if columns == 2 else [width / columns] * columns
        table = Table([[paragraph(v) for v in row] for row in rows], colWidths=widths, repeatRows=1 if index else 0, hAlign="LEFT")
        commands = [("VALIGN", (0, 0), (-1, -1), "TOP"), ("GRID", (0, 0), (-1, -1), .4, colors.HexColor("#d7deea")),
                    ("LEFTPADDING", (0, 0), (-1, -1), 8), ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                    ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, colors.HexColor("#f3f6fc")])]
        if index: commands.append(("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#dce7fa")))
        table.setStyle(TableStyle(commands)); story += [table, Spacer(1, 14)]
    story.append(paragraph("Detailed filtered records are available in the Excel and CSV exports. Forecasts are estimates; check incomplete periods and missing values against the original source."))
    buffer = BytesIO()
    def footer(canvas, doc):
        canvas.setFont(font, 8); canvas.setFillColor(colors.HexColor("#536179"))
        canvas.drawString(40, 25, "BIZINTEL AI - business report")
        canvas.drawRightString(A4[0] - 40, 25, str(doc.page))
    SimpleDocTemplate(buffer, pagesize=A4, leftMargin=40, rightMargin=40, topMargin=40, bottomMargin=45,
                      title="BIZINTEL AI business report", author="BIZINTEL AI").build(story, onFirstPage=footer, onLaterPages=footer)
    return Response(buffer.getvalue(), media_type="application/pdf", headers={"Content-Disposition": 'attachment; filename="BIZINTEL-report.pdf"', "Cache-Control": "no-store"})
