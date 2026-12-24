"""
A small tool-using AI agent powered by Gemini (google-genai SDK).

Setup:
    pip install -r requirements.txt
    export GEMINI_API_KEY="your-key"     # get one at https://aistudio.google.com/apikey
    python agent.py

-- instructions --

first you have to add your own key to .env

cd to folder marvin 
type py agent.py in the terminal

this opens ai agent:
prompt it with png path within sample
you> /img person3.png | what's in this picture? | what's in this picture?       
exit type ctrl+C

gemini api key is stored in key.env

to add sample photos, put them in sample folder
"""

import ast
import operator
import os
import sys
from datetime import datetime
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv()


MODEL = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")

SYSTEM_PROMPT = (
    "You will receive a facial photo of a senior and you are to analyze their health condition. "
    "If they are healthy condition, respond with 'Good'."
    "if there is something unusual or harmful in their physical condition, respond with one-three words that describes the issue."
)

FEW_SHOT_HISTORY = [
    types.Content(
        role="user",
        parts=[types.Part.from_text(text="/img person1.png | what's in this picture? | what's in this picture?")],
    ),
    types.Content(
        role="model",
        parts=[types.Part.from_text(text="Good")],
    ),
    types.Content(
        role="user",
        parts=[types.Part.from_text(text="/img person2.png | what's in this picture? | what's in this picture?")],
    ),
    types.Content(
        role="model",
        parts=[types.Part.from_text(text="Skin Rash")],
    ),
    types.Content(
        role="user",
        parts=[types.Part.from_text(text="/img person3.png | what's in this picture? | what's in this picture?")],
    ),
    types.Content(
        role="model",
        parts=[types.Part.from_text(text="Pink Eye")],
    ),
    types.Content(
        role="user",
        parts=[types.Part.from_text(text="/img person4.png | what's in this picture? | what's in this picture?")],
    ),
    types.Content(
        role="model",
        parts=[types.Part.from_text(text="Bruise")],
    )

    # zi hao was here
]

