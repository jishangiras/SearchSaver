import asyncio
import json
import os
import re
import uuid
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, field_validator
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types
from dotenv import load_dotenv

from .agent import create_agent
from .prefetch import prefetch_es_context, build_prompt
from .apply_fixes import apply_and_verify

load_dotenv()

app = FastAPI(title="SearchSaver")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

FRONTEND_DIR = Path(__file__).parent.parent / "frontend"
KEEPALIVE_INTERVAL = 15  # seconds

# Hosted-demo defaults: the form is pre-filled with DEFAULT_ES_URL and, when the
# request targets that cluster, the server supplies ES_API_KEY so visitors never
# need a key. DEMO_CLUSTER_READONLY locks Apply (writes) on that shared cluster so
# visitors can analyse freely but not mutate it. All unset locally → no key
# injection, Apply allowed.
DEFAULT_ES_URL        = os.environ.get("ES_URL", "")
DEFAULT_ES_API_KEY    = os.environ.get("ES_API_KEY", "")
DEMO_CLUSTER_READONLY = os.environ.get("DEMO_CLUSTER_READONLY", "").lower() in ("1", "true", "yes")


def _internal_url(url: str) -> str:
    """Apply the same localhost → docker-service rewrite used when connecting, so URL
    comparisons are done on the address actually reached (closes a gate-bypass via localhost)."""
    return url.replace("localhost", os.environ.get("ES_INTERNAL_HOST", "localhost")).rstrip("/")


def _is_default_cluster(url: str) -> bool:
    return bool(DEFAULT_ES_URL) and _internal_url(url) == _internal_url(DEFAULT_ES_URL)


def _resolve_api_key(es_url: str, es_api_key: str) -> str:
    """Use the caller's key if given; otherwise supply the server key only when the
    request targets our own default cluster (never leak it to arbitrary clusters)."""
    if es_api_key:
        return es_api_key
    return DEFAULT_ES_API_KEY if _is_default_cluster(es_url) else ""


class AnalyzeRequest(BaseModel):
    es_url: str
    es_api_key: str = ""
    avg_order_value: float = 85.0

    @field_validator("es_url")
    @classmethod
    def validate_url(cls, v: str) -> str:
        v = v.strip()
        if not v.startswith(("http://", "https://")):
            raise ValueError("es_url must start with http:// or https://")
        return v

    @field_validator("avg_order_value")
    @classmethod
    def validate_aov(cls, v: float) -> float:
        if v <= 0 or v > 1_000_000:
            raise ValueError("avg_order_value must be between 1 and 1,000,000")
        return v


@app.get("/health")
async def health():
    """Cloud Run / load-balancer health check."""
    return {"status": "ok"}


@app.get("/")
async def root():
    return FileResponse(FRONTEND_DIR / "index.html")


@app.get("/api/config")
async def config():
    """Public config for the frontend: the default cluster to pre-fill and whether
    Apply is locked on it. The API key is never exposed — it's injected server-side."""
    return {
        "default_es_url": DEFAULT_ES_URL,
        "demo_cluster_readonly": DEMO_CLUSTER_READONLY and bool(DEFAULT_ES_URL),
    }


@app.post("/api/analyze")
async def analyze(req: AnalyzeRequest):

    async def generate():
        # ── Step 0: Pre-fetch ES data in Python (server-side aggregations) ──
        yield f"data: {json.dumps({'type': 'step', 'message': '🔍 Discovering indices...'})}\n\n"
        # Rewrite localhost → docker service name when running inside Docker
        internal_es_url = req.es_url.replace("localhost", os.environ.get("ES_INTERNAL_HOST", "localhost"))
        es_api_key = _resolve_api_key(req.es_url, req.es_api_key)
        try:
            ctx = await prefetch_es_context(internal_es_url, es_api_key)
        except Exception as e:
            yield f"data: {json.dumps({'type': 'error', 'message': f'ES connection failed: {e}'})}\n\n"
            return

        if not ctx["zero_result_queries"]:
            yield f"data: {json.dumps({'type': 'error', 'message': 'No zero-result queries found in search logs. Make sure the log index has results_count and @timestamp fields.'})}\n\n"
            return

        n = len(ctx["zero_result_queries"])
        total_events = ctx["total_log_events"]
        cat_size = len(ctx["catalogue_sample"])
        yield f"data: {json.dumps({'type': 'step', 'message': f'📊 Found {n} zero-result queries across {total_events:,} log events...'})}\n\n"
        yield f"data: {json.dumps({'type': 'step', 'message': f'🗂  Read {cat_size} catalogue products...'})}\n\n"

        yield f"data: {json.dumps({'type': 'step', 'message': '✦ Classifying fixes with Gemini 2.5 Flash...'})}\n\n"
        yield f"data: {json.dumps({'type': 'step', 'message': f'⚙️  Generating synonym & spelling rules for {n} queries...'})}\n\n"
        yield f"data: {json.dumps({'type': 'step', 'message': '💰 Calculating recovered revenue...'})}\n\n"

        prompt = build_prompt(ctx, req.es_url, req.avg_order_value)
        try:
            agent = create_agent()
            session_svc = InMemorySessionService()
            runner = Runner(
                agent=agent,
                app_name="searchsaver",
                session_service=session_svc,
            )
            session = await session_svc.create_session(
                app_name="searchsaver",
                user_id="user",
                session_id=str(uuid.uuid4()),
            )

            # Keepalive: send SSE comment every KEEPALIVE_INTERVAL seconds so
            # proxies / Cloud Run don't close the long-running connection.
            last_keepalive = asyncio.get_event_loop().time()

            async for event in runner.run_async(
                user_id="user",
                session_id=session.id,
                new_message=types.Content(
                    role="user",
                    parts=[types.Part(text=prompt)],
                ),
            ):
                now = asyncio.get_event_loop().time()
                if now - last_keepalive >= KEEPALIVE_INTERVAL:
                    yield ": keepalive\n\n"
                    last_keepalive = now

                fn_calls = (
                    event.get_function_calls()
                    if hasattr(event, "get_function_calls")
                    else []
                )
                if fn_calls:
                    for fc in fn_calls:
                        step = _tool_to_step(fc.name)
                        yield f"data: {json.dumps({'type': 'step', 'message': step})}\n\n"

                # Handle malformed function call — Gemini occasionally wraps
                # tool calls in print() or other invalid syntax
                if hasattr(event, 'error_code') and event.error_code == 'MALFORMED_FUNCTION_CALL':
                    yield f"data: {json.dumps({'type': 'step', 'message': '⚠️  Retrying malformed tool call...'})}\n\n"
                    continue

                if event.is_final_response():
                    parts = event.content.parts if (event.content and event.content.parts) else []
                    if parts:
                        raw = parts[0].text.strip() if parts[0].text else ""
                        result = _extract_result_json(raw)

                        # Don't auto-apply — return analysis only.
                        # User reviews results and explicitly triggers /api/apply.
                        result["_meta"] = {
                            "es_url": req.es_url,
                            "product_index": ctx.get("product_index", ""),
                        }
                        yield f"data: {json.dumps({'type': 'result', 'data': result})}\n\n"

            yield f"data: {json.dumps({'type': 'done'})}\n\n"

        except Exception as e:
            msg = str(e)
            # Friendly messages for common errors
            if "429" in msg or "RESOURCE_EXHAUSTED" in msg:
                msg = "Gemini API rate limit hit. Wait 60 seconds and try again, or the Cloud Run deployment uses Vertex AI with no limits."
            elif "UNAVAILABLE" in msg or "503" in msg:
                msg = "Gemini API temporarily unavailable. Please retry in 30 seconds."
            elif "MALFORMED_FUNCTION_CALL" in msg:
                msg = "Agent produced an invalid tool call. Please retry."
            yield f"data: {json.dumps({'type': 'error', 'message': msg})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


class ApplyRequest(BaseModel):
    es_url: str
    es_api_key: str = ""
    product_index: str
    elasticsearch_settings_applied: str
    test_queries: list = []


@app.post("/api/apply")
async def apply(req: ApplyRequest):
    """User-triggered: apply the AI-generated settings to Elasticsearch."""
    from fastapi import HTTPException

    # Read-only guard: writes are blocked on the shared hosted demo cluster so
    # visitors can analyse freely but never mutate it. Connect your own cluster to apply.
    if DEMO_CLUSTER_READONLY and _is_default_cluster(req.es_url):
        raise HTTPException(
            status_code=403,
            detail="Apply is disabled on the shared demo cluster. "
                   "Connect your own Elasticsearch cluster to apply fixes.",
        )

    internal_url = req.es_url.replace(
        "localhost", os.environ.get("ES_INTERNAL_HOST", "localhost")
    )
    es_api_key = _resolve_api_key(req.es_url, req.es_api_key)
    try:
        verifications = await apply_and_verify(
            internal_url, es_api_key,
            req.product_index,
            req.elasticsearch_settings_applied,
            req.test_queries,
        )
        return {"status": "ok", "verification_results": verifications}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


def _extract_result_json(text: str) -> dict:
    """
    Robustly extract the result JSON from the agent's final response.
    The agent often wraps its reasoning + JSON in a long text blob.
    Strategy: find the outermost { } that contains our expected keys.
    """
    # 1. Try the whole text directly
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass

    # 2. Try fenced code blocks (```json ... ``` or ``` ... ```) — last one wins
    for block in reversed(re.findall(r'```(?:json)?\s*(\{[\s\S]*?\})\s*```', text)):
        try:
            return json.loads(block)
        except json.JSONDecodeError:
            continue

    # 3. Find the JSON object that contains our schema anchor keys
    for anchor in ('"total_zero_result_queries_analysed"', '"monthly_revenue_recovered_usd"', '"fixes"'):
        idx = text.rfind(anchor)
        if idx == -1:
            continue
        start = text.rfind('{', 0, idx)
        if start == -1:
            continue
        # Walk forward to find the matching closing brace
        depth = 0
        for i in range(start, len(text)):
            if text[i] == '{':
                depth += 1
            elif text[i] == '}':
                depth -= 1
                if depth == 0:
                    try:
                        return json.loads(text[start:i + 1])
                    except json.JSONDecodeError:
                        break

    # 4. Fallback: return the raw text as summary with zeros
    return {
        "summary": text[:500],
        "monthly_revenue_recovered_usd": 0,
        "annual_revenue_recovered_usd": 0,
        "total_zero_result_queries_analysed": 0,
        "queries_fixed": 0,
        "queries_unfixable": 0,
        "fixes": [],
        "unfixable": [],
        "elasticsearch_settings_applied": "",
        "verification_results": [],
    }


def _tool_to_step(tool_name: str) -> str:
    mapping = {
        # Discovery
        "list_indices":          "🔍 Discovering indices...",
        "get_shards":            "🩺 Checking cluster health...",
        "get_cluster_info":      "🩺 Reading cluster info...",
        # Analysis
        "search":                "📊 Querying search logs...",
        "esql":                  "📊 Running analytics query...",
        "async_search":          "📊 Running async analytics...",
        # Catalogue
        "get_mappings":          "🗂  Reading catalogue structure...",
        "get_field_capabilities":"🗂  Inspecting field types...",
        # Applying fixes
        "close_index":           "🔒 Closing index for update...",
        "put_index_settings":    "⚙️  Applying analysis settings...",
        "put_mapping":           "⚙️  Updating field mappings...",
        "open_index":            "🔓 Re-opening index...",
        "refresh_index":         "🔄 Refreshing index...",
        "create_index":          "🏗  Creating index...",
        "delete_index":          "🗑  Removing old index...",
        "index_document":        "📥 Indexing document...",
        "bulk":                  "📥 Bulk indexing...",
        # Misc
        "count":                 "🔢 Counting documents...",
        "get_document":          "📄 Reading document...",
    }
    return mapping.get(tool_name, f"⚡ {tool_name}...")


app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")
