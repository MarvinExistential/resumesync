from datetime import datetime
from pathlib import Path

from flask import Flask, jsonify, request
from werkzeug.utils import secure_filename

UPLOADS = Path(__file__).parent / "uploads"
UPLOADS.mkdir(exist_ok=True)
POSTINGS = Path(__file__).parent / "postings"
POSTINGS.mkdir(exist_ok=True)
ALLOWED = {".pdf", ".doc", ".docx"}

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 20 * 1024 * 1024  # job pages can be large


@app.post("/upload")
def upload():
    # Only extensions may upload; this blocks ordinary websites.
    if not request.headers.get("Origin", "").startswith("chrome-extension://"):
        return jsonify(error="Request not allowed."), 403

    file = request.files.get("resume")
    if not file or not file.filename:
        return jsonify(error="No file received."), 400

    suffix = Path(file.filename).suffix.lower()
    if suffix not in ALLOWED:
        return jsonify(error="Choose a PDF or Word file."), 400

    stem = secure_filename(Path(file.filename).stem) or "resume"
    target = UPLOADS / f"{stem}{suffix}"
    number = 1
    while target.exists():  # never overwrite an earlier upload
        target = UPLOADS / f"{stem}_{number}{suffix}"
        number += 1

    file.save(target)
    return jsonify(saved_as=target.name)


@app.post("/posting")
def posting():
    if not request.headers.get("Origin", "").startswith("chrome-extension://"):
        return jsonify(error="Request not allowed."), 403

    data = request.get_json(silent=True) or {}
    html = data.get("html")
    if not html:
        return jsonify(error="No page content received."), 400

    stem = secure_filename(data.get("title", ""))[:80] or "posting"
    stem = f"{datetime.now():%Y-%m-%d_%H%M%S}_{stem}"
    target = POSTINGS / f"{stem}.html"
    number = 1
    while target.exists():
        target = POSTINGS / f"{stem}_{number}.html"
        number += 1

    target.write_text(html, encoding="utf-8", errors="replace")
    return jsonify(saved_as=target.name)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)
