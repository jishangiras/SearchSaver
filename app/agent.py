import os
import google.genai as genai
from google.adk import Agent
from .prompts import SYSTEM_PROMPT

_PROJECT  = os.environ.get("GOOGLE_CLOUD_PROJECT")
_LOCATION = os.environ.get("GOOGLE_CLOUD_LOCATION", "us-central1")
_USE_VERTEX = os.environ.get("GOOGLE_GENAI_USE_VERTEXAI", "false").lower() == "true"
_MODEL = "gemini-2.5-flash"

# Force Vertex AI client initialisation before ADK creates its own.
# This ensures ADK inherits the Vertex AI backend (billed via GCP, no free-tier cap)
# rather than falling back to the AI Studio endpoint.
if _USE_VERTEX:
    genai.Client(vertexai=True, project=_PROJECT, location=_LOCATION)


def create_agent() -> Agent:
    """Tool-free agent. Everything the model needs is pre-fetched into the prompt
    (see app/prefetch.py) and fixes are applied in Python (see app/apply_fixes.py),
    so the agent only reasons over data and emits JSON. Giving it MCP tools here
    made Gemini attempt (and frequently malform) tool calls it never needed —
    the main cause of failed analyses — so it has none."""
    return Agent(
        name="searchsaver",
        model=_MODEL,
        instruction=SYSTEM_PROMPT,
    )
