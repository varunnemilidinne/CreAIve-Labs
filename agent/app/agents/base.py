"""
Base class for all 10 CreativeLabs test agents.
Each agent runs a scripted step-by-step test (simulates a human clicking through the dashboard).
"""

from __future__ import annotations

import time
import traceback
from dataclasses import dataclass, field
from typing import Callable, Awaitable, Any


@dataclass
class Step:
    name: str
    action: Callable[[], Awaitable[Any]]
    expect: str = ""  # what success looks like (for the report)


@dataclass
class StepResult:
    step: str
    passed: bool
    duration_ms: float
    output: Any = None
    error: str = ""


@dataclass
class AgentReport:
    agent_name: str
    business_type: str
    steps: list[StepResult] = field(default_factory=list)

    @property
    def passed(self) -> int:
        return sum(1 for s in self.steps if s.passed)

    @property
    def total(self) -> int:
        return len(self.steps)

    @property
    def accuracy(self) -> float:
        return (self.passed / self.total * 100) if self.total else 0

    @property
    def ok(self) -> bool:
        return self.passed == self.total


class BaseTestAgent:
    name: str = "BaseAgent"
    business_type: str = "unknown"

    def steps(self) -> list[Step]:
        """Override to define the step-by-step test script."""
        raise NotImplementedError

    async def run(self) -> AgentReport:
        report = AgentReport(agent_name=self.name, business_type=self.business_type)
        for step in self.steps():
            t0 = time.perf_counter()
            try:
                output = await step.action()
                ms = (time.perf_counter() - t0) * 1000
                report.steps.append(StepResult(step.name, True, ms, output))
            except Exception as e:
                ms = (time.perf_counter() - t0) * 1000
                report.steps.append(StepResult(step.name, False, ms, error=str(e)))
        return report
