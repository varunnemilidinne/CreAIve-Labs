"""Per-request identity and correlation ids, carried through async calls."""
from __future__ import annotations

import contextvars
import uuid
from dataclasses import dataclass, field
from typing import Literal

AuthKind = Literal["service", "user", "cron", "internal"]


@dataclass
class RequestContext:
    auth_kind: AuthKind
    feature: str
    tenant_id: str | None = None
    user_id: str | None = None
    role: str | None = None
    email: str | None = None
    is_admin: bool = False
    permissions: frozenset[str] = frozenset()
    session_id: str | None = None
    request_id: str = field(default_factory=lambda: uuid.uuid4().hex)
    trace_id: str | None = None
    workflow_id: str | None = None
    agent_run_id: str | None = None

    def can(self, permission: str) -> bool:
        if self.is_admin or "*" in self.permissions:
            return True
        domain = permission.split(".")[0]
        return permission in self.permissions or f"{domain}.*" in self.permissions

    def child(self, **overrides) -> "RequestContext":
        data = {**self.__dict__, **overrides}
        return RequestContext(**data)


_current: contextvars.ContextVar[RequestContext | None] = contextvars.ContextVar("creaive_ctx", default=None)


def current() -> RequestContext | None:
    return _current.get()


def bind(ctx: RequestContext) -> contextvars.Token:
    return _current.set(ctx)


def unbind(token: contextvars.Token) -> None:
    _current.reset(token)
