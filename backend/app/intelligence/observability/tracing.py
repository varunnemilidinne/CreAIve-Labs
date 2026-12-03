"""OpenTelemetry tracing for the runtime.

Spans are real OpenTelemetry spans. A buffering processor keeps finished spans
per trace in memory and `flush_trace()` writes them to `ai_spans` in one call
at the end of the request (serverless functions cannot rely on background
exporters). When OTEL_EXPORTER_OTLP_ENDPOINT is set, spans are also exported
over OTLP/HTTP to any collector (Grafana, Honeycomb, Jaeger...).
"""
from __future__ import annotations

import json
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator

from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import ReadableSpan, SpanProcessor, TracerProvider
from opentelemetry.trace import Status, StatusCode

from ..config import settings

MAX_IO_CHARS = 6000


def _jsonable(value: Any) -> str:
    from ..security.guardrails import redact
    try:
        text = json.dumps(value, default=str)
    except Exception:
        text = str(value)
    text = redact(text)  # traces never store raw phone numbers, emails or card numbers
    return text if len(text) <= MAX_IO_CHARS else text[:MAX_IO_CHARS] + "...[truncated]"


class BufferingProcessor(SpanProcessor):
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._spans: dict[str, list[ReadableSpan]] = {}

    def on_start(self, span, parent_context=None) -> None:  # noqa: D401
        return None

    def on_end(self, span: ReadableSpan) -> None:
        tid = format(span.context.trace_id, "032x")
        with self._lock:
            self._spans.setdefault(tid, []).append(span)

    def take(self, trace_id: str) -> list[ReadableSpan]:
        with self._lock:
            return self._spans.pop(trace_id, [])

    def shutdown(self) -> None:
        return None

    def force_flush(self, timeout_millis: int = 30000) -> bool:
        return True


_buffer = BufferingProcessor()
_provider = TracerProvider(resource=Resource.create({
    "service.name": "creaive-intelligence",
    "deployment.environment": settings().environment,
    "service.version": settings().git_sha,
}))
_provider.add_span_processor(_buffer)
if settings().otlp_endpoint:
    from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
    from opentelemetry.sdk.trace.export import BatchSpanProcessor
    _provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))

tracer = _provider.get_tracer("creaive.intelligence")


@contextmanager
def span(name: str, kind: str, input: Any = None, **attributes: Any) -> Iterator[trace.Span]:
    """Open a child span. `kind` groups spans in the UI (router, context,
    retrieval, model, tool, validator, agent, workflow, browser, db, cache)."""
    attrs = {"creaive.kind": kind, **{k: v if isinstance(v, (str, int, float, bool)) else _jsonable(v) for k, v in attributes.items() if v is not None}}
    if input is not None:
        attrs["io.input"] = _jsonable(input)
    with tracer.start_as_current_span(name, attributes=attrs) as s:
        try:
            yield s
        except Exception as e:
            s.set_status(Status(StatusCode.ERROR, str(e)[:500]))
            s.record_exception(e)
            raise


def set_output(s: trace.Span, output: Any) -> None:
    s.set_attribute("io.output", _jsonable(output))


def current_trace_id() -> str | None:
    ctx = trace.get_current_span().get_span_context()
    return format(ctx.trace_id, "032x") if ctx and ctx.is_valid else None


def _row(sp: ReadableSpan, tenant_id: str | None) -> dict:
    attrs = dict(sp.attributes or {})
    kind = str(attrs.pop("creaive.kind", "internal"))
    inp = attrs.pop("io.input", None)
    out = attrs.pop("io.output", None)
    started = datetime.fromtimestamp((sp.start_time or 0) / 1e9, tz=timezone.utc)
    dur = ((sp.end_time or sp.start_time or 0) - (sp.start_time or 0)) / 1e6

    def parse(v):
        if v is None:
            return None
        try:
            return json.loads(v)
        except Exception:
            return v

    return {
        "span_id": format(sp.context.span_id, "016x"),
        "trace_id": format(sp.context.trace_id, "032x"),
        "parent_span_id": format(sp.parent.span_id, "016x") if sp.parent else None,
        "name": sp.name,
        "kind": kind,
        "started_at": started.isoformat(),
        "duration_ms": round(dur, 3),
        "status": "error" if sp.status.status_code == StatusCode.ERROR else "ok",
        "tenant_id": tenant_id,
        "attributes": {k: v for k, v in attrs.items()} | ({"error": sp.status.description} if sp.status.description else {}),
        "input": parse(inp),
        "output": parse(out),
    }


def take_span_rows(trace_id: str, tenant_id: str | None) -> list[dict]:
    return [_row(s, tenant_id) for s in _buffer.take(trace_id)]
