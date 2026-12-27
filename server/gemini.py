"""Shared Gemini call used by the classes that need AI."""
import json
import os
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import types

ENV = Path(__file__).parent.parent / ".env"


def ask_json(contents, schema, **config):
    # Re-read so edits apply without a restart and replace stale terminal values
    load_dotenv(ENV, override=True)
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key.lower() in {"insert key here", "your_api_key", "replace_me"}:
        raise RuntimeError("GEMINI_API_KEY is not configured in .env.")
    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model=os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
        contents=contents,
        config=types.GenerateContentConfig(
            response_mime_type="application/json", response_schema=schema, **config),
    )
    return json.loads(response.text)
