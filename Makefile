# Override with your own: `make deploy PROJECT=my-gcp-project` (or `export PROJECT=...`)
PROJECT   ?= your-gcp-project-id
REGION    := us-central1
REGISTRY  := $(REGION)-docker.pkg.dev/$(PROJECT)/searchsaver

# Service names
APP_SVC   := searchsaver
MCP_SVC   := searchsaver-mcp

# Image tags (override: make deploy TAG=v1.2)
TAG       ?= latest

.PHONY: help setup deploy deploy-mcp deploy-app update logs rollback open

help:
	@echo ""
	@echo "  make setup        — one-time: create artifact registry + seed Elastic"
	@echo "  make deploy       — build & deploy both services"
	@echo "  make deploy-mcp   — deploy elastic-mcp only"
	@echo "  make deploy-app   — deploy app only (fast, no MCP rebuild)"
	@echo "  make update       — redeploy app from source (no Docker build)"
	@echo "  make logs         — tail live app logs"
	@echo "  make rollback     — roll back app to previous revision"
	@echo "  make open         — open the live URL"
	@echo ""

# ── One-time setup ───────────────────────────────────────────────────────────
setup:
	gcloud config set project $(PROJECT)
	gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com --quiet
	gcloud artifacts repositories create searchsaver \
	  --repository-format=docker \
	  --location=$(REGION) \
	  --description="SearchSaver images" 2>/dev/null || true
	gcloud auth configure-docker $(REGION)-docker.pkg.dev --quiet

# ── Deploy both services ──────────────────────────────────────────────────────
deploy: deploy-mcp deploy-app

# ── Deploy Elastic MCP ────────────────────────────────────────────────────────
deploy-mcp:
	@[ -n "$(ES_URL)" ]     || (echo "ERROR: ES_URL not set.  export ES_URL=https://..."; exit 1)
	@[ -n "$(ES_API_KEY)" ] || (echo "ERROR: ES_API_KEY not set. export ES_API_KEY=..."; exit 1)
	gcloud run deploy $(MCP_SVC) \
	  --image $(REGISTRY)/elastic-mcp:latest \
	  --args "http,--address,0.0.0.0:8080,--container-mode" \
	  --region $(REGION) \
	  --allow-unauthenticated \
	  --set-env-vars "ES_URL=$(ES_URL),ES_API_KEY=$(ES_API_KEY)" \
	  --memory 512Mi \
	  --cpu 1 \
	  --min-instances 0 \
	  --max-instances 3 \
	  --port 8080 \
	  --quiet
	$(eval MCP_URL := $(shell gcloud run services describe $(MCP_SVC) --region $(REGION) --format 'value(status.url)'))
	@echo "MCP URL: $(MCP_URL)"

# ── Deploy App ────────────────────────────────────────────────────────────────
deploy-app:
	@[ -n "$(GOOGLE_API_KEY)" ] || (echo "ERROR: GOOGLE_API_KEY not set. export GOOGLE_API_KEY=..."; exit 1)
	@[ -n "$(ES_URL)" ]     || (echo "ERROR: ES_URL not set.  export ES_URL=https://..."; exit 1)
	@[ -n "$(ES_API_KEY)" ] || (echo "ERROR: ES_API_KEY not set. export ES_API_KEY=..."; exit 1)
	$(eval MCP_URL := $(shell gcloud run services describe $(MCP_SVC) --region $(REGION) --format 'value(status.url)' 2>/dev/null))
	@[ -n "$(MCP_URL)" ] || (echo "ERROR: $(MCP_SVC) not deployed yet. Run make deploy-mcp first."; exit 1)
	gcloud run deploy $(APP_SVC) \
	  --source . \
	  --region $(REGION) \
	  --allow-unauthenticated \
	  --service-account searchsaver-agent@$(PROJECT).iam.gserviceaccount.com \
	  --set-env-vars "^@^GOOGLE_GENAI_USE_VERTEXAI=true@GOOGLE_CLOUD_PROJECT=$(PROJECT)@GOOGLE_CLOUD_LOCATION=$(REGION)@GOOGLE_API_KEY=$(GOOGLE_API_KEY)@ELASTIC_MCP_URL=$(MCP_URL)/mcp@ES_URL=$(ES_URL)@ES_API_KEY=$(ES_API_KEY)@DEMO_CLUSTER_READONLY=true" \
	  --memory 1Gi \
	  --cpu 2 \
	  --min-instances 0 \
	  --max-instances 5 \
	  --timeout 300 \
	  --quiet
	@echo ""
	@echo "✅ Live at: $$(gcloud run services describe $(APP_SVC) --region $(REGION) --format 'value(status.url)')"

# ── Quick app-only redeploy (source, no MCP touch) ───────────────────────────
update:
	@[ -n "$(GOOGLE_API_KEY)" ] || (echo "ERROR: GOOGLE_API_KEY not set."; exit 1)
	@[ -n "$(ES_URL)" ]     || (echo "ERROR: ES_URL not set.  export ES_URL=https://..."; exit 1)
	@[ -n "$(ES_API_KEY)" ] || (echo "ERROR: ES_API_KEY not set. export ES_API_KEY=..."; exit 1)
	$(eval MCP_URL := $(shell gcloud run services describe $(MCP_SVC) --region $(REGION) --format 'value(status.url)'))
	gcloud run deploy $(APP_SVC) \
	  --source . \
	  --region $(REGION) \
	  --service-account searchsaver-agent@$(PROJECT).iam.gserviceaccount.com \
	  --set-env-vars "^@^GOOGLE_GENAI_USE_VERTEXAI=true@GOOGLE_CLOUD_PROJECT=$(PROJECT)@GOOGLE_CLOUD_LOCATION=$(REGION)@GOOGLE_API_KEY=$(GOOGLE_API_KEY)@ELASTIC_MCP_URL=$(MCP_URL)/mcp@ES_URL=$(ES_URL)@ES_API_KEY=$(ES_API_KEY)@DEMO_CLUSTER_READONLY=true" \
	  --quiet
	@echo "✅ Updated: $$(gcloud run services describe $(APP_SVC) --region $(REGION) --format 'value(status.url)')"

# ── Ops ───────────────────────────────────────────────────────────────────────
logs:
	gcloud run services logs tail $(APP_SVC) --region $(REGION)

rollback:
	$(eval PREV := $(shell gcloud run revisions list --service $(APP_SVC) --region $(REGION) --format 'value(name)' | sed -n '2p'))
	@[ -n "$(PREV)" ] || (echo "No previous revision found."; exit 1)
	gcloud run services update-traffic $(APP_SVC) \
	  --region $(REGION) \
	  --to-revisions $(PREV)=100
	@echo "↩️  Rolled back to $(PREV)"

open:
	open "$$(gcloud run services describe $(APP_SVC) --region $(REGION) --format 'value(status.url)')"
