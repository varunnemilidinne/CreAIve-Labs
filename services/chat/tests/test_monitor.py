from creaive_chat.monitor import evaluate, health


def test_health_flags_bad_window():
    rows = [{"role": "assistant", "outcome": "fallback", "flags": ["model_error"], "latency_ms": 15000, "ttft_ms": 9000, "feedback": -1}] * 6
    checks = {c["name"]: c["ok"] for c in evaluate(health(rows, 4.5, 5.0))}
    assert not checks["site_chat.error_rate"] and not checks["site_chat.p95_latency_ms"] and not checks["site_chat.spend_vs_cap"]


def test_quiet_window_is_not_an_incident():
    rows = [{"role": "assistant", "outcome": "fallback", "flags": ["model_error"], "latency_ms": 20000}]
    assert all(c["ok"] for c in evaluate(health(rows, 0.1, 5.0)))
