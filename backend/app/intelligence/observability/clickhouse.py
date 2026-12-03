"""Optional high-volume analytics sink. Active only when CLICKHOUSE_URL is set
(for example https://user:pass@host:8443/default). Postgres stays the system
of record; ClickHouse receives a copy of traces and spans for heavy analytics."""
from __future__ import annotations

import json
from functools import lru_cache
from urllib.parse import urlparse

from ..config import settings

DDL = [
    """create table if not exists ai_traces (trace_id String, created_at DateTime64(3) default now64(3),
       tenant_id Nullable(String), feature String, task_type Nullable(String), provider Nullable(String), model Nullable(String),
       input_tokens UInt32, cached_input_tokens UInt32, output_tokens UInt32, latency_ms UInt32, cost_usd Float64,
       status String, retries UInt16, fallbacks UInt16, escalations UInt16) engine = MergeTree order by (created_at, trace_id)""",
    """create table if not exists ai_spans (span_id String, trace_id String, parent_span_id Nullable(String), name String,
       kind String, started_at DateTime64(3), duration_ms Float64, status String, tenant_id Nullable(String), attributes String)
       engine = MergeTree order by (started_at, trace_id)""",
]


@lru_cache(maxsize=1)
def _client():
    url = settings().clickhouse_url
    if not url:
        return None
    import clickhouse_connect
    u = urlparse(url)
    c = clickhouse_connect.get_client(host=u.hostname, port=u.port or 8443, username=u.username or "default",
                                      password=u.password or "", database=(u.path or "/default").lstrip("/") or "default",
                                      secure=u.scheme in ("https", "clickhouses"))
    for ddl in DDL:
        c.command(ddl)
    return c


def export_trace(row: dict, spans: list[dict]) -> None:
    c = _client()
    if c is None:
        return
    c.insert("ai_traces", [[row["trace_id"], row["tenant_id"], row["feature"], row["task_type"], row["provider"], row["model"],
                            row["input_tokens"], row["cached_input_tokens"], row["output_tokens"], row["latency_ms"] or 0,
                            float(row["cost_usd"]), row["status"], row["retries"], row["fallbacks"], row["escalations"]]],
             column_names=["trace_id", "tenant_id", "feature", "task_type", "provider", "model", "input_tokens",
                           "cached_input_tokens", "output_tokens", "latency_ms", "cost_usd", "status", "retries", "fallbacks", "escalations"])
    if spans:
        c.insert("ai_spans", [[s["span_id"], s["trace_id"], s["parent_span_id"], s["name"], s["kind"], s["started_at"],
                               s["duration_ms"], s["status"], s["tenant_id"], json.dumps(s["attributes"])] for s in spans],
                 column_names=["span_id", "trace_id", "parent_span_id", "name", "kind", "started_at", "duration_ms", "status", "tenant_id", "attributes"])
