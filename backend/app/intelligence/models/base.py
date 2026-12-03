"""ModelProvider interface. Business code depends on this, never on SDK clients."""
from __future__ import annotations

from abc import ABC, abstractmethod

from .types import ModelRequest, ModelResponse


class ModelProvider(ABC):
    name: str

    @property
    @abstractmethod
    def available(self) -> bool:
        """True when credentials are configured."""

    @abstractmethod
    async def generate(self, model: str, request: ModelRequest) -> ModelResponse:
        """One model call (text, tools, images, structured output)."""

    async def generate_structured(self, model: str, request: ModelRequest) -> ModelResponse:
        if not request.response_schema:
            raise ValueError("response_schema required")
        return await self.generate(model, request)

    async def embed(self, texts: list[str], dimensions: int = 384) -> list[list[float]]:
        raise NotImplementedError(f"{self.name} has no embeddings endpoint")

    def estimate_tokens(self, text: str) -> int:
        # ~4 characters per token for English prose; used only for budgets.
        return max(1, len(text) // 4)
