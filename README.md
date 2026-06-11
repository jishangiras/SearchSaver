<div align="center">

![SearchSaver](assets/banner.png)

# SearchSaver

**Recover the revenue your store loses to failed searches.**

[![Live Demo](https://img.shields.io/badge/live%20demo-searchsaver-0b6bff?style=flat-square)](https://searchsaver-694346005708.us-central1.run.app)
[![License: MIT](https://img.shields.io/badge/license-MIT-22a06b?style=flat-square)](LICENSE)
![Python](https://img.shields.io/badge/python-3.11-3776ab?style=flat-square)
![Gemini 2.5 Flash](https://img.shields.io/badge/Gemini-2.5%20Flash-7c3aed?style=flat-square)
![Elastic](https://img.shields.io/badge/Elastic-8.13-f0b429?style=flat-square)

**🔴 [Try the live demo →](https://searchsaver-694346005708.us-central1.run.app)** &nbsp;·&nbsp; the E-commerce demo runs **live against a real Elastic Cloud cluster** — no setup required.

</div>

---

SearchSaver is an AI agent that finds every search on your e-commerce site that returned **zero results**, automatically generates the Elasticsearch synonym & spelling-correction rules that fix them, verifies the fix, and shows you exactly how much monthly revenue you recovered.

Built for the [**Google Cloud Rapid Agent Hackathon**](https://rapid-agent.devpost.com) — **Elastic track** — with **Google ADK**, **Gemini 2.5 Flash** (via Vertex AI), and the **Elastic MCP server**.

## The problem

When a shopper searches "trainers" but your catalogue says "running shoes", they get **zero results** — and they leave. These failed searches are invisible, constant, and directly cost revenue. Most stores never even measure them.

## What it does

```
1. Connect   →  Point it at any Elasticsearch cluster (URL + API key)
2. Analyse   →  Server-side aggregations surface every zero-result query in the logs
3. Classify  →  Gemini 2.5 Flash labels each one: SYNONYM · SPELLING · CASE · MISSING
4. Fix       →  It generates real Elasticsearch analyzer settings (synonym_graph +
                pattern_replace) and, on your own cluster, applies + verifies them
5. Revenue   →  See the animated $/month you just recovered, per fix
```

---

## See it in action

The agent streams its progress live, then turns "search quality" into a concrete dollar figure:

![Analysis result — revenue recovered](assets/result.png)

<table>
<tr>
<td width="50%"><img src="assets/agent.jpg" alt="Agent running — Gemini classifies each fix"></td>
<td width="50%"><img src="assets/fixes.jpg" alt="Proposed fixes with synonym / spelling / case rules"></td>
</tr>
<tr>
<td align="center"><em>The tool-free agent reasons over pre-fetched data</em></td>
<td align="center"><em>Every fix: real query, rule type, and recovered revenue</em></td>
</tr>
</table>

On your own cluster you select which fixes to apply — it builds a correct search analyzer, re-indexes, and verifies the query now returns results:

![Selective apply with verification](assets/apply.png)

---

## How it works

SearchSaver uses a **pre-fetch pattern** — the agent never queries Elasticsearch itself. This is the key design decision that made it reliable:

```
Browser (vanilla JS + SSE)
      │  POST /api/analyze
      ▼
FastAPI (Cloud Run)
      ├─ 1. prefetch.py  ── httpx ──▶ Elasticsearch   (server-side aggregations:
      │                                                 zero-result queries, catalogue sample)
      ├─ 2. build a compact brief and hand it to ───▶  Google ADK Agent ◀──▶ Gemini 2.5 Flash
      │                                                 (TOOL-FREE: only classifies + emits JSON)
      └─ 3. apply_fixes.py ── httpx ──▶ Elasticsearch  (builds a correct analyzer, applies,
                                                         re-indexes a .search sub-field, verifies)

Elastic MCP server (docker.elastic.co/mcp/elasticsearch) runs as a second Cloud Run
service for cluster inspection.
```

**Why tool-free?** Handing the Elastic MCP toolset directly to Gemini caused it to attempt — and frequently *malform* — tool calls it never needed, the main cause of failed analyses. Pre-fetching the data in Python and letting the model only *reason* over it took reliability from ~2/3 to 5/5, and cut end-to-end time from ~90s to ~25s.

| Layer | Technology |
|---|---|
| Agent framework | Google ADK 2.1.0 |
| LLM | Gemini 2.5 Flash via **Vertex AI** |
| Partner integration | **Elastic** — Elasticsearch 8.13 + Elastic MCP server |
| API | FastAPI + uvicorn (SSE streaming) |
| Frontend | Vanilla HTML/CSS/JS — no framework |
| Hosting | Google Cloud Run |

---

## Run it locally

**Prerequisites:** Docker, Python 3.11, and a Gemini API key from [aistudio.google.com](https://aistudio.google.com/app/apikey).

```bash
git clone https://github.com/jishangiras/SearchSaver
cd SearchSaver

cp .env.example .env          # then add your GOOGLE_API_KEY

docker compose up -d          # Elasticsearch + Elastic MCP + the app

# Seed realistic demo data (48 products + 608 search events with zero-result queries)
pip install elasticsearch==8.13.0
ES_URL=http://localhost:9200 python seed/seed_demo_data.py

open http://localhost:8080
```

In the UI the cluster URL is pre-filled — just click **Find & Fix Zero-Result Searches**.

### Use your own Elastic Cloud cluster

1. Sign up at [cloud.elastic.co](https://cloud.elastic.co) (free trial, no card).
2. Create a deployment → copy the **endpoint URL**.
3. **Security → API Keys → Create API key** → copy the base64 key.
4. Paste both into the SearchSaver form. On your own cluster, fixes can be applied for real and verified.

---

## Deploy to Cloud Run

```bash
gcloud run deploy searchsaver \
  --source . \
  --region us-central1 \
  --allow-unauthenticated
```

Set runtime config via `--set-env-vars` (`GOOGLE_GENAI_USE_VERTEXAI=true`, `GOOGLE_CLOUD_PROJECT`, `ELASTIC_MCP_URL`, `ES_URL`, `ES_API_KEY`, `DEMO_CLUSTER_READONLY=true`). The `Makefile` wraps `deploy` / `update` / `rollback` / `logs` — override the project with `make deploy PROJECT=your-gcp-project`. Secrets live in `.env` / Cloud Run env and are **never** committed.

---

## Project structure

```
SearchSaver/
├── app/
│   ├── agent.py         ADK agent (tool-free) + Vertex AI init
│   ├── prefetch.py      ES aggregations + field auto-detection (httpx)
│   ├── apply_fixes.py   builds + applies + verifies analyzer settings (httpx)
│   ├── main.py          FastAPI: /, /api/config, /api/analyze (SSE), /api/apply
│   └── prompts.py       SYSTEM_PROMPT
├── frontend/            index.html · app.js · demos.js · styles.css · logo.svg
├── seed/seed_demo_data.py
├── docker-compose.yml   elasticsearch · elastic-mcp · app
├── Dockerfile · Makefile · requirements.txt
└── LICENSE              MIT
```

---

## License

[MIT](LICENSE) — Copyright (c) 2026 Jishnu Sreeranganath.
