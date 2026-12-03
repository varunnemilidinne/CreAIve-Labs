"""Anthropic adapter (official Python SDK)."""
from __future__ import annotations

import time

import anthropic

from ..config import settings
from .base import ModelProvider
from .types import ModelRequest, ModelResponse, ProviderError, Usage

WEB_FETCH_BETA = "web-fetch-2025-09-10"
STREAM_ABOVE_TOKENS = 8000


class AnthropicProvider(ModelProvider):
    name = "anthropic"

    def __init__(self, api_key: str | None = None, client: anthropic.AsyncAnthropic | None = None):
        self._key = api_key if api_key is not None else settings().anthropic_api_key
        self._client = client

    @property
    def available(self) -> bool:
        return bool(self._key) or self._client is not None

    @property
    def client(self) -> anthropic.AsyncAnthropic:
        if self._client is None:
            self._client = anthropic.AsyncAnthropic(api_key=self._key, max_retries=0)
        return self._client

    @staticmethod
    def _system(req: ModelRequest):
        if req.system is None:
            return None
        blocks = [{"type": "text", "text": req.system}] if isinstance(req.system, str) else [dict(b) for b in req.system]
        if req.cache_system and blocks and not any("cache_control" in b for b in blocks):
            blocks[-1] = {**blocks[-1], "cache_control": {"type": "ephemeral"}}
        return blocks

    async def generate(self, model: str, req: ModelRequest) -> ModelResponse:
        tools = list(req.tools)
        tool_choice = req.tool_choice
        if req.response_schema:
            tools.append({"name": req.response_schema_name, "description": "Return the final result in this exact structure.",
                          "input_schema": req.response_schema})
            tool_choice = {"type": "tool", "name": req.response_schema_name}
        params: dict = {"model": model, "max_tokens": req.max_tokens, "messages": req.messages}
        system = self._system(req)
        if system:
            params["system"] = system
        # The current Anthropic SDK no longer accepts sampling parameters (temperature):
        # determinism comes from structured outputs + deterministic validation instead.
        if tools:
            params["tools"] = tools
        if tool_choice:
            params["tool_choice"] = tool_choice
        if req.stop_sequences:
            params["stop_sequences"] = req.stop_sequences
        betas = [WEB_FETCH_BETA] if any(str(t.get("type", "")).startswith("web_fetch") for t in tools) else []
        started = time.perf_counter()
        try:
            if req.max_tokens > STREAM_ABOVE_TOKENS and not betas:
                # Long generations stream internally (no idle-connection timeouts);
                # callers still receive one final message.
                async with self.client.messages.stream(timeout=req.timeout_s, **params) as stream:
                    msg = await stream.get_final_message()
            elif betas:
                msg = await self.client.beta.messages.create(betas=betas, timeout=req.timeout_s, **params)
            else:
                msg = await self.client.messages.create(timeout=req.timeout_s, **params)
        except anthropic.RateLimitError as e:
            raise ProviderError(self.name, str(e), 429, True, "rate_limit") from e
        except anthropic.APITimeoutError as e:
            raise ProviderError(self.name, "timeout", None, True, "timeout") from e
        except anthropic.APIConnectionError as e:
            raise ProviderError(self.name, str(e), None, True, "unavailable") from e
        except anthropic.AuthenticationError as e:
            raise ProviderError(self.name, "authentication failed", 401, False, "auth") from e
        except anthropic.BadRequestError as e:
            raise ProviderError(self.name, str(e)[:500], 400, False, "invalid") from e
        except anthropic.APIStatusError as e:
            code = e.status_code
            raise ProviderError(self.name, str(e)[:500], code, code >= 500 or code == 529, "overloaded" if code == 529 else "server") from e
        latency = int((time.perf_counter() - started) * 1000)
        content = [b.model_dump(exclude_none=True) for b in msg.content]
        u = msg.usage
        stu = getattr(u, "server_tool_use", None)
        usage = Usage(input_tokens=(u.input_tokens or 0) + (getattr(u, "cache_read_input_tokens", 0) or 0) + (getattr(u, "cache_creation_input_tokens", 0) or 0),
                      output_tokens=u.output_tokens or 0,
                      cache_read_tokens=getattr(u, "cache_read_input_tokens", 0) or 0,
                      cache_write_tokens=getattr(u, "cache_creation_input_tokens", 0) or 0,
                      web_search_requests=getattr(stu, "web_search_requests", 0) or 0 if stu else 0)
        structured = None
        if req.response_schema:
            for b in content:
                if b.get("type") == "tool_use" and b.get("name") == req.response_schema_name:
                    structured = b.get("input")
            content = [b for b in content if not (b.get("type") == "tool_use" and b.get("name") == req.response_schema_name)] or content
        return ModelResponse(id=msg.id, provider=self.name, model=msg.model, content=content, stop_reason=msg.stop_reason,
                             usage=usage, structured=structured, latency_ms=latency)
