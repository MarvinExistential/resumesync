from datetime import datetime

from werkzeug.utils import secure_filename


class Summarizer:
    """Keeps a copy of each posting and condenses it for the AI prompts."""

    def __init__(self, folder):
        self.folder = folder
        folder.mkdir(exist_ok=True)

    def describe(self, job):
        bullets = lambda key: "\n".join(f"- {item}" for item in job.get(key) or [])
        return (f"Title: {job.get('title')}\nCompany: {job.get('company')}\n"
                f"Tasks:\n{bullets('tasks')}\nRequirements:\n{bullets('reqs')}\n"
                f"Posting text:\n{str(job.get('text') or '')[:8000]}")

    def save_posting(self, title, html):
        stem = secure_filename(title or "")[:80] or "posting"
        stem = f"{datetime.now():%Y-%m-%d_%H%M%S}_{stem}"
        target = self.folder / f"{stem}.html"
        number = 1
        while target.exists():
            target = self.folder / f"{stem}_{number}.html"
            number += 1
        target.write_text(html, encoding="utf-8", errors="replace")
        return target.name
