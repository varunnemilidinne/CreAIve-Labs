"""Embed claims and documents that are missing vectors (idempotent).
  python -m backend.app.intelligence.knowledge.backfill"""
from __future__ import annotations

import asyncio
import json

from ..db.client import db
from ..retrieval.embeddings import embed, to_pgvector


async def backfill(table: str, text_cols: tuple[str, ...], batch: int = 16) -> int:
    done = 0
    while True:
        rows = await db().select(table, "id," + ",".join(text_cols), {"embedding": "is.null"}, limit=batch)
        if not rows:
            return done
        vecs = await embed(["\n".join(str(r.get(c) or "") for c in text_cols) for r in rows])
        if not vecs:
            return done
        for r, v in zip(rows, vecs):
            await db().update(table, {"embedding": to_pgvector(v)}, {"id": f"eq.{r['id']}"}, returning=False)
        done += len(rows)


async def main() -> None:
    print(json.dumps({"documents": await backfill("kb_documents", ("title", "content")),
                      "claims": await backfill("kb_claims", ("statement",))}))


if __name__ == "__main__":
    asyncio.run(main())
