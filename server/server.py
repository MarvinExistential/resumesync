from pathlib import Path

from flask import Flask, jsonify, request, send_file

from export import MIMETYPES
from summarizer import Summarizer
from tailor_resume import TailorResume
from tracker import Tracker

HERE = Path(__file__).parent

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 20 * 1024 * 1024  # job pages can be large

summarizer = Summarizer(HERE / "postings")
resumes = TailorResume(HERE / "uploads", HERE / "tailored", summarizer)
tracker = Tracker(HERE, resumes.output)


@app.before_request
def extensions_only():
    # Only extensions may call the server; this blocks ordinary websites.
    if request.method == "POST" and not request.headers.get("Origin", "").startswith("chrome-extension://"):
        return jsonify(error="Request not allowed."), 403


def body():
    return request.get_json(silent=True) or {}


@app.errorhandler(ValueError)
def bad_input(error):
    return jsonify(error=str(error)), 400


@app.post("/posting")
def posting():
    data = body()
    if not data.get("html"):
        raise ValueError("No page content received.")
    return jsonify(saved_as=summarizer.save_posting(data.get("title"), data["html"]))


@app.post("/summarize")
def summarize():
    try:
        return jsonify(summarizer.summarize(body()))
    except RuntimeError as error:
        return jsonify(error=str(error)), 503
    except ValueError:
        raise
    except Exception:
        app.logger.exception("Gemini summary failed")
        return jsonify(error="Summarizing failed. Check the Gemini key and server logs."), 502


@app.post("/upload")
def upload():
    return jsonify(saved_as=resumes.upload(request.files.get("resume")))


# POST, so the extensions-only check above also protects the file names
@app.post("/resumes")
def saved_resumes():
    return jsonify(resumes=resumes.saved())


@app.post("/delete")
def delete_resume():
    name = body().get("resume")
    resumes.delete(name)
    return jsonify(deleted=name)


@app.post("/tailor")
def tailor():
    data = body()
    try:
        return jsonify(resumes.tailor(data.get("resumes") or [], data.get("job") or {},
                                      str(data.get("extra") or "").strip()))
    except RuntimeError as error:
        return jsonify(error=str(error)), 503
    except ValueError:
        raise
    except Exception:
        app.logger.exception("Gemini resume tailoring failed")
        return jsonify(error="Resume tailoring failed. Check the Gemini key and server logs."), 502


@app.post("/export")
def export():
    data = body()
    text, fmt = data.get("text"), data.get("format")
    if not isinstance(text, str) or not text.strip() or fmt not in MIMETYPES:
        raise ValueError("Nothing to export, or unknown format.")
    return send_file(resumes.export(text, fmt), mimetype=MIMETYPES[fmt],
                     as_attachment=True, download_name=f"tailored-resume.{fmt}")


@app.post("/tracker/draft")
def draft():
    return jsonify(tracker.draft(body()))


@app.post("/tracker/screenshot/delete")
def delete_screenshot():
    tracker.delete_screenshot(body().get("path"))
    return jsonify(deleted=True)


@app.post("/log")
def log():
    try:
        tracker.log(body())
    except PermissionError:
        return jsonify(error="Close applications.csv in Excel. The entry is kept and will retry."), 423
    return jsonify(logged=True)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)
