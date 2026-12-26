"""Turn the tailored resume text into a downloadable docx, pdf or md file."""
import io
import re
from xml.sax.saxutils import escape

from docx import Document
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

MIMETYPES = {
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "pdf": "application/pdf",
    "md": "text/markdown",
}


def lines(text):
    """Yield (kind, level, text) for each line of light Markdown."""
    for raw in text.splitlines():
        line = raw.strip().replace("**", "").replace("__", "")
        heading = re.match(r"(#{1,3})\s+(.*)", line)
        bullet = re.match(r"[-*•]\s+(.*)", line)
        if not line or re.fullmatch(r"[-*_]{3,}", line):
            yield "blank", 0, ""
        elif heading:
            yield "heading", len(heading[1]), heading[2]
        elif bullet:
            yield "bullet", 0, bullet[1]
        else:
            yield "text", 0, line


def export_resume(text, fmt):
    buffer = io.BytesIO()
    if fmt == "md":
        buffer.write(text.encode("utf-8"))
    elif fmt == "docx":
        document = Document()
        for kind, level, line in lines(text):
            if kind == "heading":
                document.add_heading(line, level)
            elif kind == "bullet":
                document.add_paragraph(line, style="List Bullet")
            elif kind == "text":
                document.add_paragraph(line)
        document.save(buffer)
    else:
        styles = getSampleStyleSheet()
        story = []
        for kind, level, line in lines(text):
            if kind == "blank":
                story.append(Spacer(1, 6))
            elif kind == "heading":
                story.append(Paragraph(escape(line), styles[f"Heading{level}"]))
            elif kind == "bullet":
                story.append(Paragraph(escape(line), styles["Bullet"], bulletText="•"))
            else:
                story.append(Paragraph(escape(line), styles["Normal"]))
        SimpleDocTemplate(buffer, pagesize=letter).build(story)
    buffer.seek(0)
    return buffer
