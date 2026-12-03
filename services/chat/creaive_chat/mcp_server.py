"""The tool gateway exposed over MCP (streamable HTTP at /mcp). MCP callers go through exactly the
same gateway checks as the chat agent, with read-only permissions: they can look things up but cannot
create leads or start demos. Requires `Authorization: Bearer $CHAT_MCP_TOKEN`."""
from __future__ import annotations

import hmac
import uuid
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator

from mcp.server.fastmcp import FastMCP
from starlette.types import ASGIApp, Receive, Scope, Send

from .settings import settings
from .state import Session
from .tools import gateway
from .tools import impl as _impl  # noqa: F401
from .tools.gateway import MCP_READ_PERMISSIONS, VisitContext

mcp = FastMCP("creaive-chat-tools", stateless_http=True, streamable_http_path="/")
READ_TOOLS = tuple(n for n, t in gateway.REGISTRY.items() if t.permission in MCP_READ_PERMISSIONS)


def _make(name: str, args_model: Any):
    async def tool(args: Any) -> dict:
        vc = VisitContext(session=Session(session_id=f"mcp-{uuid.uuid4().hex[:16]}"), allowed=READ_TOOLS,
                          permissions=MCP_READ_PERMISSIONS, caller="mcp")
        return await gateway.call(name, args.model_dump(), vc)
    tool.__annotations__ = {"args": args_model, "return": dict}   # real types for the MCP schema
    tool.__name__ = name.replace(".", "_")
    return tool


for _n in READ_TOOLS:
    _t = gateway.REGISTRY[_n]
    mcp.add_tool(_make(_n, _t.args), name=_n.replace(".", "_"), description=_t.description)


class BearerAuth:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            auth = dict(scope.get("headers") or []).get(b"authorization", b"").decode()
            expected = settings().mcp_token
            if not expected or not hmac.compare_digest(auth, f"Bearer {expected}"):
                await send({"type": "http.response.start", "status": 401, "headers": [(b"content-type", b"application/json")]})
                await send({"type": "http.response.body", "body": b'{"error":"unauthorized"}'})
                return
        await self.app(scope, receive, send)


mcp_app = BearerAuth(mcp.streamable_http_app())


@asynccontextmanager
async def mcp_lifespan(_: Any) -> AsyncIterator[None]:
    async with mcp.session_manager.run():
        yield
