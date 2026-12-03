"""Temporal worker (container `temporal-worker`): runs the chatbot's durable workflows."""
from __future__ import annotations

import asyncio

from temporalio.worker import Worker

from . import telemetry
from .settings import settings
from .workflows import ACTIVITIES, BookDemoWorkflow, client


async def main() -> None:
    telemetry.setup("creaive-temporal-worker")
    worker = Worker(await client(), task_queue=settings().task_queue, workflows=[BookDemoWorkflow], activities=ACTIVITIES)
    await worker.run()


if __name__ == "__main__":
    asyncio.run(main())
