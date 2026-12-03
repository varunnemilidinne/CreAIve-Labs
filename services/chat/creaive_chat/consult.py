"""Trade consultant: turns "I run a <anything>" into a specific, evidence-backed explanation.

1. classify   The visitor's own words are matched against the shared trade knowledge (hybrid FTS + pgvector
              over trade playbooks, plus each playbook's own "also called" aliases). Nothing trade-specific is
              hard-coded here; a new playbook in the knowledge base is picked up automatically.
2. needs      The matched trade's typical workflows and pain points (playbooks are model-generated reference,
              so they only steer which capabilities to show and are never stated as fact).
3. capabilities  Each need is matched to APPROVED product knowledge only: verified product documents and the
              code-owned fact sheet. A need with no approved match is returned as unmatched -> UNKNOWN.
"""
from __future__ import annotations

import re
from typing import Any

from . import state
from .facts import BY_ID, FACTS_VERSION, trade_facts

PLAYBOOK = "playbook"
_alias_mem: dict[str, list[str]] | None = None
_vec_mem: dict[str, dict[str, list[float]]] = {}

# Calibrated on gte-small (the knowledge base's embedding model), 2026-09-26: correct trades scored 0.84-0.88 with a
# 0.04+ lead over the next trade; unrelated businesses peaked at 0.78-0.835 with smaller leads.
TRADE_MIN_COS = 0.84
TRADE_MIN_MARGIN = 0.035
ALIAS_MIN_COS = 0.80
TRADE_STRONG_COS = 0.855      # strong match whose runner-up is a sibling trade (auto repair vs auto body)
CAPABILITY_MIN_SCORE = 0.815


def _label(slug: str) -> str:
    return slug.replace("_", " ")


def _bullets(text: str, heading: str, limit: int) -> list[str]:
    m = re.search(rf"{heading}:\s*\n((?:\s*-\s.+\n?)+)", text, re.I)
    if not m:
        return []
    items = [re.sub(r"\s+", " ", b.strip()[2:]).strip() for b in m.group(1).strip().splitlines() if b.strip().startswith("-")]
    return [i.split(" → ")[0] if "→" in i else i for i in items][:limit]


async def _playbooks(trade: str | None = None) -> list[dict]:
    from backend.app.intelligence.db.client import db
    f = {"doc_type": f"eq.{PLAYBOOK}"}
    if trade:
        f["trade"] = f"eq.{trade}"
    return await db().select("kb_documents", "trade,content,metadata", f, limit=600)


def _cos(a: list[float], b: list[float]) -> float:
    num = sum(x * y for x, y in zip(a, b))
    den = (sum(x * x for x in a) ** 0.5) * (sum(y * y for y in b) ** 0.5)
    return num / den if den else 0.0


def _vec(v: Any) -> list[float]:
    import json
    return json.loads(v) if isinstance(v, str) else list(v or [])


async def vectors(kind: str) -> dict[str, list[float]]:
    """Stored pgvector embeddings: one per trade (playbook chunk 0) or one per verified product document."""
    if kind not in _vec_mem:
        from backend.app.intelligence.db.client import db
        out: dict[str, list[float]] = {}
        if kind == "trades":
            for d in await db().select("kb_documents", "trade,embedding,metadata", {"doc_type": f"eq.{PLAYBOOK}"}, limit=600):
                if (d.get("metadata") or {}).get("chunk") == 0 and d.get("embedding") and d.get("trade"):
                    out[d["trade"]] = _vec(d["embedding"])
        else:
            for d in await db().select("kb_documents", "id,title,content,embedding,metadata", {"doc_type": "eq.product"}, limit=200):
                if (d.get("metadata") or {}).get("verified") and d.get("embedding"):
                    out[d["id"]] = _vec(d["embedding"])
                    _docs_mem[d["id"]] = {"title": d["title"], "content": d["content"]}
        _vec_mem[kind] = out
    return _vec_mem[kind]


_docs_mem: dict[str, dict] = {}


async def aliases() -> dict[str, list[str]]:
    """trade slug -> names people use for it, read from the playbooks themselves (cached)."""
    global _alias_mem
    if _alias_mem is None:
        cached = await state.cache_get("aliases", FACTS_VERSION)
        if cached is None:
            cached = {}
            for d in await _playbooks():
                if (d.get("metadata") or {}).get("chunk") == 0 and d.get("trade"):
                    names = [_label(d["trade"])] + _bullets(d["content"], "Also called", 12)
                    cached[d["trade"]] = sorted({n.lower() for n in names if n})
            await state.cache_set("aliases", cached, FACTS_VERSION, ttl_s=6 * 3600)
        _alias_mem = cached
    return _alias_mem or {}


def alias_hits(text: str, table: dict[str, list[str]]) -> dict[str, int]:
    t = " " + re.sub(r"[^a-z0-9 ]", " ", text.lower()) + " "
    out: dict[str, int] = {}
    for slug, names in table.items():
        for n in names:
            stem = n.rstrip("s")
            if len(stem) >= 4 and re.search(rf"\b{re.escape(stem)}(s|es|ing|er|ers)?\b", t):
                out[slug] = max(out.get(slug, 0), len(stem))
    return out


async def classify(description: str) -> dict:
    """Candidates from hybrid retrieval (FTS + pgvector) and the playbooks' own aliases, reranked by cosine
    similarity to each trade's stored embedding. Confidence is calibrated, not assumed."""
    from backend.app.intelligence.retrieval.embeddings import embed_one
    from backend.app.intelligence.retrieval.hybrid import Scope, search
    candidates: set[str] = set()
    try:
        candidates |= {str(h.extra["trade"]) for h in await search(description[:400], Scope(doc_types=[PLAYBOOK]), k=12)
                       if h.kind == "document" and h.extra.get("trade")}
    except Exception:
        pass
    named = alias_hits(description, await aliases())
    candidates |= set(named)
    q = await embed_one(description[:400])
    tv = await vectors("trades")
    if q is None or not tv:
        return {"trade": None, "confidence": "none", "candidates": []}
    all_scores = sorted(((_cos(q, v), t) for t, v in tv.items()), reverse=True)
    candidates |= {t for _, t in all_scores[:3]}
    ranked = sorted(((_cos(q, tv[t]) + (0.02 if t in named else 0.0), t) for t in candidates if t in tv), reverse=True)[:3]
    if not ranked:
        return {"trade": None, "confidence": "none", "candidates": []}
    top_s, top = ranked[0]
    second = next((s for s, t in all_scores if t != top), 0.0)
    raw = _cos(q, tv[top])
    if (raw >= TRADE_MIN_COS and raw - second >= TRADE_MIN_MARGIN) or (top in named and raw >= ALIAS_MIN_COS):
        conf = "high"
    elif (raw >= TRADE_MIN_COS - 0.01 and raw - second >= TRADE_MIN_MARGIN / 2) or raw >= TRADE_STRONG_COS:
        conf = "medium"
    else:
        conf = "low"
    return {"trade": top, "label": _label(top), "confidence": conf, "similarity": round(raw, 3), "margin": round(raw - second, 3),
            "candidates": [{"trade": t, "label": _label(t), "score": round(s, 3)} for s, t in ranked]}


async def needs(trade: str, limit: int = 5) -> list[str]:
    docs = sorted(await _playbooks(trade), key=lambda d: (d.get("metadata") or {}).get("chunk", 0))
    text = "\n".join(d["content"] for d in docs)
    pains = _bullets(text, "Pain points", 4)
    flow = _bullets(text, "Typical workflow", 3)
    seen: list[str] = []
    for n in pains + flow:
        if n and n not in seen:
            seen.append(n)
    return seen[:limit]


_STOP = {"module", "the", "and", "for", "with", "from", "your", "their"}


async def match_needs(need_list: list[str]) -> list[tuple[str, list[dict]]]:
    """Each need -> approved capabilities: verified product documents reranked by cosine similarity plus a
    small boost when the module's own name appears in the need. Below the calibrated floor = no match."""
    from backend.app.intelligence.retrieval.embeddings import embed
    pv = await vectors("products")
    vecs = await embed(need_list) if need_list else []
    out: list[tuple[str, list[dict]]] = []
    for need, v in zip(need_list, vecs or []):
        words = set(re.findall(r"[a-z]{4,}", need.lower()))
        scored = []
        for did, dv in pv.items():
            title = _docs_mem[did]["title"]
            tw = {w for w in re.findall(r"[a-z]{4,}", title.lower()) if w not in _STOP}
            boost = 0.03 if tw & words else 0.0
            scored.append((_cos(v, dv) + boost, did))
        scored.sort(reverse=True)
        caps = [{"id": f"doc:{did}", "title": _docs_mem[did]["title"], "text": _docs_mem[did]["content"][:500],
                 "url": "https://www.creaivelabs.com", "score": round(sc, 3)}
                for sc, did in scored[:2] if sc >= CAPABILITY_MIN_SCORE]
        out.append((need, caps))
    return out


async def consult(description: str) -> dict[str, Any]:
    cls = await classify(description)
    base = [BY_ID["own_dashboard"], BY_ID["trades_generated"], BY_ID["phone_agent"], BY_ID["marketing"]]
    setup = [{"id": f"fact:{f.id}", "title": f.id.replace("_", " "), "text": f.text, "url": f.url} for f in base]
    if not cls["trade"] or cls["confidence"] == "low":
        return {"classification": cls, "typical_needs": [], "matches": [], "unmatched_needs": [], "setup": setup,
                "guidance": "The business type is unclear. Ask one short question about what the business does. "
                            "You may still say every business gets its own system with the phone agent and marketing tools (cite setup ids)."}
    key = ("consult", cls["trade"])
    cached = await state.cache_get(*key, FACTS_VERSION)
    if cached is None:
        matches, unmatched = [], []
        for n, caps in await match_needs(await needs(cls["trade"])):
            (matches.append({"need": n, "capabilities": caps}) if caps else unmatched.append(n))
        cached = {"typical_needs": [m["need"] for m in matches] + unmatched, "matches": matches, "unmatched_needs": unmatched}
        await state.cache_set(key[0], cached, key[1], FACTS_VERSION, ttl_s=6 * 3600)
    featured = [{"id": f"fact:{f.id}", "title": f.id.replace("_", " "), "text": f.text, "url": f.url} for f in trade_facts(cls["trade"])]
    return {"classification": cls, **cached, "setup": featured + setup, "featured": featured,
            "guidance": ("Explain specifically how CreAIve would help this business. If setup has a fact written for this trade "
                         "(featured), lead with it. Then pick 2 to 4 matches, name the need in plain words "
                         "('businesses like yours often ...'), then the capability that addresses it, citing its id. Needs come from an "
                         "unverified trade reference: never state them as facts about this visitor. For unmatched needs, say it is not "
                         "something you can confirm today. Never describe a capability that is not in matches or setup.")}
