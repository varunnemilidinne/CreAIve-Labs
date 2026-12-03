"""
10-Agent Test Orchestrator
Runs all 10 specialized agents in sequence, step by step.
Each agent simulates a human clicking through one business type dashboard.
Produces a full accuracy report showing pass/fail per step per agent.

Algorithm: Sequential State-Machine Testing
  - Each agent owns its business type's full state
  - Steps run in order (earlier steps can set state for later steps)
  - Every assertion checks real output, not mocks
  - Final score: X/Y steps passed across all agents
"""

from __future__ import annotations

import asyncio
import time
from rich.console import Console
from rich.table import Table
from rich.panel import Panel
from rich.progress import Progress, SpinnerColumn, TextColumn
from rich import box

from .agent_01_dashboard   import DashboardTestAgent
from .agent_02_gym         import GymTestAgent
from .agent_03_auto        import AutoTestAgent
from .agent_04_grooming    import GroomingTestAgent
from .agent_05_spa         import SpaTestAgent
from .agent_06_clinic      import ClinicTestAgent
from .agent_07_photography import PhotographyTestAgent
from .agent_08_landscaping import LandscapingTestAgent
from .agent_09_foodtruck   import FoodTruckTestAgent
from .agent_10_restaurant  import RestaurantTestAgent
from .base import AgentReport

console = Console()

ALL_AGENTS = [
    DashboardTestAgent(),
    GymTestAgent(),
    AutoTestAgent(),
    GroomingTestAgent(),
    SpaTestAgent(),
    ClinicTestAgent(),
    PhotographyTestAgent(),
    LandscapingTestAgent(),
    FoodTruckTestAgent(),
    RestaurantTestAgent(),
]


async def run_all(agents=None, verbose=True) -> list[AgentReport]:
    agents = agents or ALL_AGENTS
    reports: list[AgentReport] = []

    console.print(Panel.fit(
        "[bold cyan]CreativeLabs — 10-Agent Test Suite[/bold cyan]\n"
        "Algorithm: Sequential State-Machine Testing\n"
        "Each agent simulates step-by-step human interaction per business type",
        box=box.DOUBLE_EDGE,
    ))
    console.print()

    total_start = time.perf_counter()

    for agent in agents:
        console.print(f"[bold yellow]Agent {agents.index(agent)+1}/10:[/bold yellow] [cyan]{agent.name}[/cyan] ({agent.business_type})")

        report = await agent.run()
        reports.append(report)

        for step in report.steps:
            icon = "[green]✓[/green]" if step.passed else "[red]✗[/red]"
            label = f"  {icon} {step.step} ({step.duration_ms:.0f}ms)"
            if not step.passed:
                label += f" [red]→ {step.error[:70]}[/red]"
            console.print(label)

        color = "green" if report.ok else "yellow" if report.accuracy >= 80 else "red"
        console.print(f"  [{color}]{report.passed}/{report.total} steps passed ({report.accuracy:.0f}%)[/{color}]\n")

    total_ms = (time.perf_counter() - total_start) * 1000

    # ── Summary table ─────────────────────────────────────────────────────────
    table = Table(title="10-Agent Test Results", box=box.ROUNDED, show_lines=True)
    table.add_column("#",             style="dim",    width=3)
    table.add_column("Agent",         style="cyan",   no_wrap=True)
    table.add_column("Business Type", style="white")
    table.add_column("Steps",         justify="center")
    table.add_column("Passed",        justify="center")
    table.add_column("Accuracy",      justify="center")
    table.add_column("Status",        justify="center")

    total_passed = 0
    total_steps  = 0

    for i, report in enumerate(reports, 1):
        total_passed += report.passed
        total_steps  += report.total
        accuracy = f"{report.accuracy:.0f}%"
        color = "green" if report.ok else "yellow" if report.accuracy >= 80 else "red"
        status = f"[{color}]{'PASS' if report.ok else 'PARTIAL' if report.accuracy >= 80 else 'FAIL'}[/{color}]"
        table.add_row(
            str(i),
            report.agent_name,
            report.business_type,
            str(report.total),
            str(report.passed),
            f"[{color}]{accuracy}[/{color}]",
            status,
        )

    console.print(table)

    overall_pct = (total_passed / total_steps * 100) if total_steps else 0
    color = "green" if overall_pct == 100 else "yellow" if overall_pct >= 80 else "red"

    console.print(Panel(
        f"[{color}]OVERALL: {total_passed}/{total_steps} steps passed — {overall_pct:.1f}% accuracy[/{color}]\n"
        f"[dim]Total time: {total_ms/1000:.1f}s across {len(reports)} agents[/dim]",
        box=box.HEAVY,
    ))

    # ── Failed steps detail ───────────────────────────────────────────────────
    failures = [(r.agent_name, s) for r in reports for s in r.steps if not s.passed]
    if failures:
        console.print("\n[bold red]Failed steps:[/bold red]")
        for agent_name, step in failures:
            console.print(f"  [red]✗[/red] [{agent_name}] {step.step}")
            console.print(f"      [dim]{step.error}[/dim]")

    return reports


async def run_single(agent_number: int) -> AgentReport:
    """Run a single agent by number (1-10)."""
    agent = ALL_AGENTS[agent_number - 1]
    console.print(f"\n[bold]Running {agent.name} only...[/bold]\n")
    reports = await run_all([agent])
    return reports[0]


if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1:
        n = int(sys.argv[1])
        asyncio.run(run_single(n))
    else:
        asyncio.run(run_all())
