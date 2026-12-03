"""OpenAI adapter (official Python SDK). Enabled when OPENAI_API_KEY is set.

Translates Anthropic-format messages (text, base64 images, tool_use,
tool_result) to Chat Completions and back.
"""
from __future__ import annotations

import json
import time

from ..config import settings
from .base import ModelProvider
from .types import ModelRequest, ModelResponse, ProviderError, Usage


def to_openai_messages(req: ModelRequest) -> list[dict]:
    out: list[dict] = []
    if req.system:
        sys_text = req.system if isinstance(req.system, str) else "\n\n".join(b.get("text", "") for b in req.system)
        out.append({"role": "system", "content": sys_text})
    for m in req.messages:
        content = m["content"]
        if isinstance(content, str):
            out.append({"role": m["role"], "content": content})
            continue
        parts, tool_calls = [], []
        for b in content:
            t = b.get("type")
            if t == "text":
                parts.append({"type": "text", "text": b["text"]})
            elif t == "image" and b.get("source", {}).get("type") == "base64":
                src = b["source"]
                parts.append({"type": "image_url", "image_url": {"url": f"data:{src['media_type']};base64,{src['data']}"}})
            elif t == "tool_use":
                tool_calls.append({"id": b["id"], "type": "function", "function": {"name": b["name"], "arguments": json.dumps(b.get("input", {}))}})
            elif t == "tool_result":
                rc = b.get("content")
                out.append({"role": "tool", "tool_call_id": b["tool_use_id"],
                            "content": rc if isinstance(rc, str) else json.dumps(rc)})
        if m["role"] == "assistant":
            msg: dict = {"role": "assistant", "content": "".join(p.get("text", "") for p in parts) or None}
            if tool_calls:
                msg["tool_calls"] = tool_calls
            out.append(msg)
        elif parts:
            out.append({"role": "user", "content": parts})
    return out


class OpenAIProvider(ModelProvider):
    name = "openai"

    def __init__(self, api_key: str | None = None, client=None):
        self._key = api_key if api_key is not None else settings().openai_api_key
        self._client = client

    @property
    def available(self) -> bool:
        return bool(self._key) or self._client is not None

    @property
    def client(self):
        if self._client is None:
            import openai
            self._client = openai.AsyncOpenAI(api_key=self._key, max_retries=0)
        return self._client

    async def generate(self, model: str, req: ModelRequest) -> ModelResponse:
        import openai
        params: dict = {"model": model, "messages": to_openai_messages(req), "max_completion_tokens": req.max_tokens}
        if req.temperature is not None:
            params["temperature"] = req.temperature
        custom = [t for t in req.tools if "input_schema" in t]
        if custom:
            params["tools"] = [{"type": "function", "function": {"name": t["name"], "description": t.get("description", ""),
                                                                  "parameters": t["input_schema"]}} for t in custom]
        if req.response_schema:
            params["response_format"] = {"type": "json_schema", "json_schema": {"name": req.response_schema_name,
                                                                                  "schema": req.response_schema}}
        started = time.perf_counter()
        try:
            r = await self.client.chat.completions.create(timeout=req.timeout_s, **params)
        except openai.RateLimitError as e:
            raise ProviderError(self.name, str(e), 429, True, "rate_limit") from e
        except openai.APITimeoutError as e:
            raise ProviderError(self.name, "timeout", None, True, "timeout") from e
        except openai.APIConnectionError as e:
            raise ProviderError(self.name, str(e), None, True, "unavailable") from e
        except openai.AuthenticationError as e:
            raise ProviderError(self.name, "authentication failed", 401, False, "auth") from e
        except openai.BadRequestError as e:
            raise ProviderError(self.name, str(e)[:500], 400, False, "invalid") from e
        except openai.APIStatusError as e:
            raise ProviderError(self.name, str(e)[:500], e.status_code, e.status_code >= 500, "server") from e
        choice = r.choices[0]
        content: list[dict] = []
        if choice.message.content:
            content.append({"type": "text", "text": choice.message.content})
        for tc in choice.message.tool_calls or []:
            content.append({"type": "tool_use", "id": tc.id, "name": tc.function.name,
                            "input": json.loads(tc.function.arguments or "{}")})
        structured = None
        if req.response_schema and choice.message.content:
            try:
                structured = json.loads(choice.message.content)
            except json.JSONDecodeError:
                structured = None
        u = r.usage
        cached = getattr(getattr(u, "prompt_tokens_details", None), "cached_tokens", 0) or 0
        stop = {"stop": "end_turn", "length": "max_tokens", "tool_calls": "tool_use"}.get(choice.finish_reason, choice.finish_reason)
        return ModelResponse(id=r.id, provider=self.name, model=r.model, content=content, stop_reason=stop,
                             usage=Usage(input_tokens=u.prompt_tokens, output_tokens=u.completion_tokens, cache_read_tokens=cached),
                             structured=structured, latency_ms=int((time.perf_counter() - started) * 1000))

    async def embed(self, texts: list[str], dimensions: int = 384) -> list[list[float]]:
        r = await self.client.embeddings.create(model="text-embedding-3-small", input=texts, dimensions=dimensions)
        return [d.embedding for d in r.data]
