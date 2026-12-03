"""Contract tests: every argument our adapters send must exist in the real SDK
signature (the fake providers used elsewhere cannot catch SDK changes)."""
from __future__ import annotations

import inspect

import anthropic

from backend.app.intelligence.models.anthropic_provider import AnthropicProvider
from backend.app.intelligence.models.types import ModelRequest


class _Capture:
    def __init__(self):
        self.kwargs = None
        self.messages = self

    async def create(self, **kwargs):
        self.kwargs = kwargs
        raise RuntimeError("captured")


async def test_anthropic_adapter_sends_only_supported_arguments():
    cap = _Capture()
    p = AnthropicProvider(api_key="x", client=cap)
    req = ModelRequest(system="s", messages=[{"role": "user", "content": "hi"}], max_tokens=10, temperature=0.2,
                       tools=[{"name": "t", "description": "d", "input_schema": {"type": "object"}}], stop_sequences=["x"],
                       response_schema={"type": "object", "properties": {"a": {"type": "string"}}})
    try:
        await p.generate("claude-haiku-4-5-20251001", req)
    except RuntimeError:
        pass
    allowed = set(inspect.signature(anthropic.resources.messages.AsyncMessages.create).parameters)
    assert cap.kwargs and set(cap.kwargs) <= allowed, set(cap.kwargs) - allowed
