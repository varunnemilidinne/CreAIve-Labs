"""Versioned prompt registry.

Prompt text lives in files: prompts/versions/<prompt_id>/v<N>.md, with a
header block:

    ---
    purpose: Plan a business configuration from claims and the module catalog
    status: active            # draft | canary | active | retired
    models: claude-sonnet-4-6, claude-sonnet-5
    ---
    <stable system prompt>

Selection: flag `prompt.<prompt_id>` (variant {"version": N}) wins for its
cohort (canary); otherwise the highest version marked active. Every trace
stores prompt_id + version.
"""
from __future__ import annotations

import pathlib
import re
from dataclasses import dataclass

from .. import flags
from ..observability.context import RequestContext

ROOT = pathlib.Path(__file__).parent / "versions"


@dataclass(frozen=True)
class PromptVersion:
    prompt_id: str
    version: int
    purpose: str
    status: str
    models: tuple[str, ...]
    body: str


def _parse(path: pathlib.Path, prompt_id: str) -> PromptVersion:
    text = path.read_text()
    meta: dict[str, str] = {}
    body = text
    m = re.match(r"^---\n(.*?)\n---\n(.*)$", text, re.S)
    if m:
        for line in m.group(1).splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                meta[k.strip()] = v.split("#", 1)[0].strip()
        body = m.group(2)
    version = int(path.stem.lstrip("v"))
    return PromptVersion(prompt_id, version, meta.get("purpose", ""), meta.get("status", "draft"),
                         tuple(x.strip() for x in meta.get("models", "").split(",") if x.strip()), body.strip())


def versions(prompt_id: str) -> list[PromptVersion]:
    d = ROOT / prompt_id
    if not d.is_dir():
        raise KeyError(f"unknown prompt {prompt_id}")
    return sorted((_parse(p, prompt_id) for p in d.glob("v*.md")), key=lambda p: p.version)


def all_prompts() -> list[PromptVersion]:
    return [v for d in sorted(ROOT.iterdir()) if d.is_dir() for v in versions(d.name)]


async def get(prompt_id: str, ctx: RequestContext | None = None) -> PromptVersion:
    vs = versions(prompt_id)
    chosen = await flags.variant(f"prompt.{prompt_id}", ctx)
    if chosen and chosen.get("version") is not None:
        for v in vs:
            if v.version == int(chosen["version"]):
                return v
    active = [v for v in vs if v.status == "active"]
    if not active:
        raise LookupError(f"prompt {prompt_id} has no active version")
    return active[-1]


def db_rows() -> list[dict]:
    return [{"prompt_id": p.prompt_id, "version": p.version, "purpose": p.purpose, "body": p.body,
             "model_compatibility": list(p.models), "status": p.status} for p in all_prompts()]
