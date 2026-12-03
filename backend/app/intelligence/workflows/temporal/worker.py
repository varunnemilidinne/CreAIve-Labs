"""Temporal worker: python -m backend.app.intelligence.workflows.temporal.worker"""
from __future__ import annotations

import asyncio

from temporalio.worker import Worker

from .client import TASK_QUEUE, connect
from .definitions import BusinessOnboardingTemporal, advance_run


async def main() -> None:
    client = await connect()
    worker = Worker(client, task_queue=TASK_QUEUE, workflows=[BusinessOnboardingTemporal], activities=[advance_run])
    await worker.run()


if __name__ == "__main__":
    asyncio.run(main())
