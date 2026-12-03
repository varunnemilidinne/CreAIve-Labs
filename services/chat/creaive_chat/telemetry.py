"""OpenTelemetry: every chat request is a trace; every stage (gateway, router, context, retrieval,
LLM, tool, validation) is a span with its own timing. Metrics feed p50/p95/p99 and cost panels."""
from __future__ import annotations

import time
from contextlib import contextmanager
from typing import Any, Iterator

from opentelemetry import metrics, trace
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

from .settings import settings

_ready = False


def setup(service: str = "creaive-chat-api") -> None:
    global _ready
    if _ready:
        return
    res = Resource.create({"service.name": service, "service.version": settings().version,
                           "deployment.environment": settings().environment})
    tp = TracerProvider(resource=res)
    readers = []
    if settings().otlp_endpoint:
        from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
        from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
        from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
        tp.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
        readers.append(PeriodicExportingMetricReader(OTLPMetricExporter(), export_interval_millis=15000))
    trace.set_tracer_provider(tp)
    metrics.set_meter_provider(MeterProvider(resource=res, metric_readers=readers))
    _ready = True


tracer = trace.get_tracer("creaive.chat")
_meter = metrics.get_meter("creaive.chat")
latency_ms = _meter.create_histogram("chat.turn.latency", unit="ms", description="Full turn latency")
ttft_ms = _meter.create_histogram("chat.turn.ttft", unit="ms", description="Time to first streamed token")
stage_ms = _meter.create_histogram("chat.stage.latency", unit="ms", description="Latency per pipeline stage")
cost_usd = _meter.create_counter("chat.cost", unit="usd", description="Model cost")
turns = _meter.create_counter("chat.turns", description="Turns by outcome, intent and decision")
tool_calls = _meter.create_counter("chat.tool.calls", description="Tool calls by tool and status")
guard_hits = _meter.create_counter("chat.guardrail.hits", description="Guardrail flags")


def trace_id() -> str:
    ctx = trace.get_current_span().get_span_context()
    return format(ctx.trace_id, "032x") if ctx.trace_id else ""


@contextmanager
def stage(name: str, timings: dict[str, int] | None = None, **attrs: Any) -> Iterator[trace.Span]:
    """A span for one pipeline stage; also records its duration into `timings` and the stage histogram."""
    start = time.perf_counter()
    with tracer.start_as_current_span(f"chat.{name}", attributes={k: v for k, v in attrs.items() if v is not None}) as sp:
        try:
            yield sp
        finally:
            ms = int((time.perf_counter() - start) * 1000)
            sp.set_attribute("duration_ms", ms)
            stage_ms.record(ms, {"stage": name})
            if timings is not None:
                timings[name] = timings.get(name, 0) + ms
