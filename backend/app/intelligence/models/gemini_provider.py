"""Google Gemini adapter (official google-genai SDK). Enabled when GEMINI_API_KEY is set."""
from __future__ import annotations

import base64
import json
import time

from ..config import settings
from .base import ModelProvider
from .types import ModelRequest, ModelResponse, ProviderError, Usage


class GeminiProvider(ModelProvider):
    name = "gemini"

    def __init__(self, api_key: str | None = None, client=None):
        self._key = api_key if api_key is not None else settings().gemini_api_key
        self._client = client

    @property
    def available(self) -> bool:
        return bool(self._key) or self._client is not None

    @property
    def client(self):
        if self._client is None:
            from google import genai
            self._client = genai.Client(api_key=self._key)
        return self._client

    @staticmethod
    def to_contents(req: ModelRequest) -> list[dict]:
        contents = []
        names: dict[str, str] = {}
        for m in req.messages:
            role = "model" if m["role"] == "assistant" else "user"
            blocks = [{"type": "text", "text": m["content"]}] if isinstance(m["content"], str) else m["content"]
            parts = []
            for b in blocks:
                t = b.get("type")
                if t == "text":
                    parts.append({"text": b["text"]})
                elif t == "image" and b.get("source", {}).get("type") == "base64":
                    parts.append({"inline_data": {"mime_type": b["source"]["media_type"], "data": base64.b64decode(b["source"]["data"])}})
                elif t == "tool_use":
                    names[b["id"]] = b["name"]
                    parts.append({"function_call": {"name": b["name"], "args": b.get("input", {})}})
                elif t == "tool_result":
                    rc = b.get("content")
                    parts.append({"function_response": {"name": names.get(b["tool_use_id"], "tool"),
                                                        "response": {"result": rc if isinstance(rc, (str, dict, list)) else str(rc)}}})
            if parts:
                contents.append({"role": role, "parts": parts})
        return contents

    async def generate(self, model: str, req: ModelRequest) -> ModelResponse:
        from google.genai import errors, types
        sys_text = None
        if req.system:
            sys_text = req.system if isinstance(req.system, str) else "\n\n".join(b.get("text", "") for b in req.system)
        cfg: dict = {"max_output_tokens": req.max_tokens, "system_instruction": sys_text}
        if req.temperature is not None:
            cfg["temperature"] = req.temperature
        custom = [t for t in req.tools if "input_schema" in t]
        if custom:
            cfg["tools"] = [types.Tool(function_declarations=[types.FunctionDeclaration(
                name=t["name"], description=t.get("description", ""), parameters_json_schema=t["input_schema"]) for t in custom])]
        if req.response_schema:
            cfg["response_mime_type"] = "application/json"
            cfg["response_json_schema"] = req.response_schema
        started = time.perf_counter()
        try:
            r = await self.client.aio.models.generate_content(model=model, contents=self.to_contents(req),
                                                              config=types.GenerateContentConfig(**cfg))
        except errors.APIError as e:
            code = getattr(e, "code", None) or 500
            raise ProviderError(self.name, str(e)[:500], code, code in (429, 500, 503), "rate_limit" if code == 429 else "server") from e
        except Exception as e:
            raise ProviderError(self.name, str(e)[:500], None, True, "unavailable") from e
        content: list[dict] = []
        cand = (r.candidates or [None])[0]
        for i, p in enumerate((cand.content.parts if cand and cand.content else []) or []):
            if getattr(p, "text", None):
                content.append({"type": "text", "text": p.text})
            fc = getattr(p, "function_call", None)
            if fc:
                content.append({"type": "tool_use", "id": f"gem_{i}", "name": fc.name, "input": dict(fc.args or {})})
        structured = None
        if req.response_schema:
            try:
                structured = json.loads(r.text or "")
            except Exception:
                structured = None
        um = r.usage_metadata
        return ModelResponse(id=getattr(r, "response_id", "") or "", provider=self.name, model=model, content=content,
                             stop_reason="tool_use" if any(b["type"] == "tool_use" for b in content) else "end_turn",
                             usage=Usage(input_tokens=getattr(um, "prompt_token_count", 0) or 0,
                                         output_tokens=getattr(um, "candidates_token_count", 0) or 0,
                                         cache_read_tokens=getattr(um, "cached_content_token_count", 0) or 0),
                             structured=structured, latency_ms=int((time.perf_counter() - started) * 1000))

    async def embed(self, texts: list[str], dimensions: int = 384) -> list[list[float]]:
        from google.genai import types
        r = await self.client.aio.models.embed_content(model="text-embedding-004", contents=texts,
                                                       config=types.EmbedContentConfig(output_dimensionality=dimensions))
        return [e.values for e in r.embeddings]
