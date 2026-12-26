import csv
import os
import threading
from pathlib import Path

CSV_PATH = Path(__file__).parent / "applications.csv"
HEADER = ["position name", "url", "date posted", "date applied", "status"]
_lock = threading.Lock()


def _clean(value):
    text = " ".join(str(value or "").split())
    # Stop spreadsheets from running page text as a formula
    return "'" + text if text.startswith(("=", "+", "-", "@")) else text


def log_application(title, url, posted, applied, status):
    """Add a row, or update the existing row with the same URL."""
    row = [_clean(v) for v in (title, url, posted, applied, status)]
    with _lock:
        rows = []
        if CSV_PATH.exists():
            with CSV_PATH.open(newline="", encoding="utf-8-sig") as file:
                rows = list(csv.reader(file))[1:]
        for i, old in enumerate(rows):
            if len(old) > 1 and old[1] == row[1]:
                rows[i] = row
                break
        else:
            rows.append(row)
        # Write a temp file first so a crash can't leave a half-written CSV
        temp = CSV_PATH.with_suffix(".tmp")
        with temp.open("w", newline="", encoding="utf-8-sig") as file:
            writer = csv.writer(file)
            writer.writerow(HEADER)
            writer.writerows(rows)
        os.replace(temp, CSV_PATH)
