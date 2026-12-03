"""Seed internal knowledge (idempotent; re-running replaces, never duplicates).

  python -m backend.app.intelligence.knowledge.seed

* Product docs (Level 4, doc_type=product): one per catalog module.
* Trade playbooks (Level 4, doc_type=playbook): from business_knowledge_base.
  Those rows were model-generated and never verified, so they are stored as
  documents labeled unverified - never as verified claims.
"""
from __future__ import annotations

import ast
import asyncio
import json

from ..db.client import db
from ..knowledge import documents, sources
from ..knowledge.trade_profiles import slug
from ..validation.catalog import HOSTS, MODULES


def _list(v) -> list:
    if isinstance(v, list):
        return v
    if not v:
        return []
    for parse in (json.loads, ast.literal_eval):
        try:
            out = parse(v)
            return out if isinstance(out, list) else [out]
        except Exception:
            continue
    return [str(v)]


async def seed_product() -> int:
    n = 0
    for m in MODULES.values():
        hosts = ", ".join(f"{h} ({p})" for h, p in sorted(m.pages.items()))
        text = (f"The {m.label} module ({m.id}): {m.description}.\n\nAvailable on these dashboards: {hosts}.\n\n"
                + (f"Requires: {', '.join(m.depends_on)}.\n\n" if m.depends_on else "")
                + (f"Supports custom fields.\n\n" if m.field_capable else "")
                + (f"Views: {', '.join(m.views)}.\n\n" if m.views else "")
                + ("The AI phone agent can create records in this module.\n\n" if m.phone_bookable else "")
                + ("Always enabled for every business.\n" if m.mandatory else ""))
        await documents.ingest("product", f"Module: {m.label}", text, metadata={"module_id": m.id, "verified": True},
                               replace_key=f"product:{m.id}")
        n += 1
    return n


async def seed_playbooks() -> int:
    rows = await db().select("business_knowledge_base", "*", {}, limit=500)
    n = 0
    for r in rows:
        trade = slug(r["business_type"])
        parts = [f"{r['business_type'].title()} playbook (model-generated reference, not verified)."]
        for title, key in (("Also called", "aliases"), ("Key services", "key_services"), ("Typical workflow", "domain_workflow"),
                           ("Caller scenarios", "caller_scenarios"), ("Pain points", "pain_points")):
            items = _list(r.get(key))
            if items:
                parts.append(f"{title}:\n" + "\n".join(f"- {i}" for i in items[:20]))
        if r.get("domain_knowledge"):
            parts.append(f"Background:\n{r['domain_knowledge']}")
        if r.get("ai_prompt_context"):
            parts.append(f"Phone agent guidance:\n{r['ai_prompt_context']}")
        content = "\n\n".join(parts)
        src = await sources.save_source(sources.SourceIn(source_type="INTERNAL", content=content, title=f"business_knowledge_base:{trade}",
                                                         trade=trade, metadata={"generated_by": r.get("generated_by"), "verified": False}))
        await documents.ingest("playbook", f"{r['business_type'].title()} playbook", content, trade=trade, source_id=src["id"],
                               metadata={"verified": False, "origin": "business_knowledge_base"}, replace_key=f"playbook:{trade}")
        n += 1
    return n


async def main() -> None:
    print(json.dumps({"product_docs": await seed_product(), "playbooks": await seed_playbooks(), "hosts": list(HOSTS)}))


if __name__ == "__main__":
    asyncio.run(main())
