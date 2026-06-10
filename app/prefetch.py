"""
Pre-fetch ES data before handing off to the agent.
Runs server-side aggregations so we never send raw documents to Gemini —
handles large datasets efficiently regardless of index size.
"""
import asyncio
import json
import httpx


async def prefetch_es_context(es_url: str, es_api_key: str) -> dict:
    """
    Query ES directly and return a compact summary for the agent prompt.
    Uses aggregations — scales to any dataset size.
    """
    headers = {"Content-Type": "application/json"}
    if es_api_key:
        headers["Authorization"] = f"ApiKey {es_api_key}"

    base = es_url.rstrip("/")

    async with httpx.AsyncClient(verify=False, timeout=30.0) as client:

        # 1. Discover indices
        r = await client.get(f"{base}/_cat/indices?h=index&format=json", headers=headers)
        indices = [i["index"] for i in r.json() if not i["index"].startswith(".")]

        # 2. Find product catalogue and search-log indices
        product_idx = _pick_index(indices, ["product", "catalogue", "item", "inventory"])
        log_idx     = _pick_index(indices, ["search", "log", "query", "click", "analytic", "event"])

        result = {
            "indices": indices,
            "product_index": product_idx,
            "log_index": log_idx,
            "zero_result_queries": [],
            "low_ctr_queries": [],
            "catalogue_sample": [],
            "catalogue_fields": [],
            "total_log_events": 0,
        }

        if not log_idx or not product_idx:
            return result

        # 3. Detect timestamp and query_term field names dynamically
        r = await client.get(f"{base}/{log_idx}/_mapping", headers=headers)
        log_props = r.json().get(log_idx, {}).get("mappings", {}).get("properties", {}) if r.is_success else {}

        ts_field = "@timestamp" if "@timestamp" in log_props else "timestamp"
        qt_field = log_props.get("query_term", {})
        # Use keyword subfield if available, else try .keyword, else raw field
        if qt_field.get("type") == "keyword":
            qt_agg_field = "query_term"
        elif "fields" in qt_field and "keyword" in qt_field["fields"]:
            qt_agg_field = "query_term.keyword"
        else:
            qt_agg_field = "query_term.keyword"  # ES will auto-create for text fields

        # Top 100 zero-result queries (server-side aggregation)
        agg_query = {
            "size": 0,
            "query": {"bool": {"filter": [{"term": {"results_count": 0}}]}},
            "aggs": {
                "top_queries": {
                    "terms": {"field": qt_agg_field, "size": 100, "order": {"_count": "desc"}}
                }
            }
        }
        r = await client.post(f"{base}/{log_idx}/_search", headers=headers, json=agg_query)
        if r.is_success:
            buckets = r.json().get("aggregations", {}).get("top_queries", {}).get("buckets", [])
            result["zero_result_queries"] = [
                {"query": b["key"], "count": b["doc_count"]} for b in buckets
            ]

        # 4. Low CTR queries (results but nobody clicks)
        low_ctr_query = {
            "size": 0,
            "query": {
                "bool": {
                    "filter": [
                        {"range": {"results_count": {"gt": 0}}},
                        {"range": {"click_through_rate": {"lt": 0.05}}}
                    ]
                }
            },
            "aggs": {
                "top_queries": {
                    "terms": {"field": qt_agg_field, "size": 30, "order": {"_count": "desc"}}
                }
            }
        }
        r = await client.post(f"{base}/{log_idx}/_search", headers=headers, json=low_ctr_query)
        if r.is_success:
            buckets = r.json().get("aggregations", {}).get("top_queries", {}).get("buckets", [])
            result["low_ctr_queries"] = [
                {"query": b["key"], "count": b["doc_count"]} for b in buckets
            ]

        # 5. Total log event count
        r = await client.get(f"{base}/{log_idx}/_count", headers=headers)
        if r.is_success:
            result["total_log_events"] = r.json().get("count", 0)

        # 6. Catalogue field names (mappings only — no documents needed)
        r = await client.get(f"{base}/{product_idx}/_mapping", headers=headers)
        if r.is_success:
            props = list(r.json().get(product_idx, {}).get("mappings", {}).get("properties", {}).keys())
            result["catalogue_fields"] = props

        # 7. Small catalogue sample (10 docs — enough for naming conventions)
        r = await client.post(
            f"{base}/{product_idx}/_search",
            headers=headers,
            json={"size": 10, "_source": ["name", "category", "brand", "tags"]}
        )
        if r.is_success:
            hits = r.json().get("hits", {}).get("hits", [])
            result["catalogue_sample"] = [h["_source"] for h in hits]

    return result


def _pick_index(indices: list, keywords: list) -> str:
    for kw in keywords:
        for idx in indices:
            if kw in idx.lower():
                return idx
    return indices[0] if indices else ""


def build_prompt(ctx: dict, es_url: str, avg_order_value: float) -> str:
    """Build a focused prompt with pre-fetched data injected."""
    zero = ctx["zero_result_queries"]
    low  = ctx["low_ctr_queries"]
    sample = ctx["catalogue_sample"]

    return f"""You are an Elasticsearch search quality expert. All discovery is DONE — data is pre-fetched below.
DO NOT use search, esql, list_indices, get_mappings, or get_shards tools. That data is already here.
ONLY use close_index, put_index_settings, put_mapping, open_index, refresh_index tools to apply fixes.

=== PRE-FETCHED DATA ===
PRODUCT INDEX: {ctx["product_index"]}
CATALOGUE FIELDS: {", ".join(ctx["catalogue_fields"])}

CATALOGUE SAMPLE — product names only (to understand terminology):
{json.dumps([p.get("name","") for p in sample if p.get("name")], indent=2)}

ZERO-RESULT QUERIES — last 30 days (count = monthly searches):
{json.dumps(zero, indent=2)}

LOW CTR QUERIES (results exist but <5% click-through):
{json.dumps(low[:10], indent=2)}
=== END PRE-FETCHED DATA ===

STEP 1 — GENERATE FIXES
For each zero-result query classify and fix:
  SYNONYM  — e.g. "trainers" when catalogue has "running shoes" → synonym rule
  SPELLING — e.g. "adibas" → pattern_replace filter
  CASE     — e.g. "NIKE AIR" → lowercase normaliser
  MISSING  — product not in catalogue, cannot fix

Build ONE Elasticsearch settings JSON with:
  analysis.filter.synonym_filter: type synonym_graph, list all synonym rules
  analysis.filter.spell_*: one pattern_replace filter per spelling fix
  analysis.analyzer.search_analyzer: tokenizer standard, filters [lowercase, spell_*, synonym_filter]
  mappings.properties.name.fields.search: type text, analyzer search_analyzer
  mappings.properties.description: type text, analyzer search_analyzer

STEP 2 — REVENUE
avg_order_value = {avg_order_value}
conversion_rate = 0.03
revenue per query = (count × 30 / days_in_data) × conversion_rate × avg_order_value

OUTPUT: Return ONLY valid JSON — no markdown, no explanation, just the JSON object with these keys:
total_zero_result_queries_analysed, queries_fixed, queries_unfixable,
monthly_revenue_recovered_usd, annual_revenue_recovered_usd,
fixes (array: query, frequency_per_month, fix_type, fix_description, revenue_recovered_usd),
unfixable (array: query, reason),
elasticsearch_settings_applied (string of the full settings JSON),
verification_results (array: query, results_count_before, results_count_after),
summary (one sentence).
"""
