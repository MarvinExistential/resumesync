from google import genai
from dotenv import load_dotenv

load_dotenv()
client = genai.Client()  # reads GEMINI_API_KEY automatically

response = client.models.generate_content(
    model="gemini-3.8-flash",
    contents="Tell me one surprising fun fact in two sentences or fewer.",
)

print(response.text)