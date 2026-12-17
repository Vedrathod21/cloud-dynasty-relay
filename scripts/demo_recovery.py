#!/usr/bin/env python3
"""Cloud Dynasty Free-Tier Relay — Interactive recovery demo.

Demonstrates:
1. Job starts on simulated Colab
2. Checkpoints every N steps
3. Forced disconnect mid-job
4. Recovery onto simulated Kaggle from last verified checkpoint
5. Completion with zero loss of committed steps
"""

from __future__ import annotations

import sys
from pathlib import Path

# Allow running from repo root
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from rich.console import Console
from rich.panel import Panel
from rich.table import Table

from core.orchestrator import RelayOrchestrator
from core.state_machine import JobStatus
from providers.local import LocalProvider
from providers.simulated import SimulatedColabProvider, SimulatedKaggleProvider

console = Console()


def main() -> None:
    storage = Path("storage_demo")
    if storage.exists():
        import shutil
        shutil.rmtree(storage)

    console.print(
        Panel.fit(
            "[bold gold1]CLOUD DYNASTY[/]  ·  Free-Tier Relay MVP\n"
            "[dim]Beyond Boundaries. Beyond Time.[/]\n\n"
            "Demo: Colab → disconnect → Kaggle recovery",
            border_style="gold1",
        )
    )

    colab = SimulatedColabProvider()
    kaggle = SimulatedKaggleProvider()
    local = LocalProvider()
    orch = RelayOrchestrator(storage_root=storage, providers=[colab, kaggle, local])

    console.print("\n[bold]1. Submitting job to simulated Colab…[/]")
    job = orch.submit(total_steps=30, checkpoint_every=5, preferred_provider="colab")
    console.print(f"   Job ID : [cyan]{job.job_id}[/]")
    console.print(f"   Provider: [cyan]{job.provider}[/]")

    console.print("\n[bold]2. Running until simulated disconnect at step 17…[/]")
    job = orch.run_until(job.job_id, simulate_failure_at=17)
    console.print(f"   Status      : [red]{job.status.value}[/]")
    console.print(f"   Current step: {job.current_step}")

    latest = orch.checkpoints.get_latest(job.job_id)
    console.print(f"   Last checkpoint: step [green]{latest.global_step}[/] ({latest.checkpoint_id})")

    console.print("\n[bold]3. Recovering onto simulated Kaggle…[/]")
    job = orch.recover(job.job_id, preferred_provider="kaggle")
    console.print(f"   Status  : [green]{job.status.value}[/]")
    console.print(f"   Provider: [cyan]{job.provider}[/]")
    console.print(f"   Resumed from step: [green]{job.current_step}[/]")

    console.print("\n[bold]4. Completing remaining work…[/]")
    job = orch.run_until(job.job_id)

    table = Table(title="Final Job Report", show_header=True, header_style="bold gold1")
    table.add_column("Field")
    table.add_column("Value")
    table.add_row("Job ID", job.job_id)
    table.add_row("Status", job.status.value)
    table.add_row("Final Provider", job.provider or "—")
    table.add_row("Final Step", str(job.current_step))
    table.add_row("Total Steps", str(job.total_steps))
    table.add_row("Checkpoints", str(len([h for h in job.history if "checkpoint" in h.get("event", "")])))
    console.print(table)

    if job.status == JobStatus.COMPLETED and job.current_step == 30:
        console.print("\n[bold green]✓ Recovery successful — zero loss of committed checkpoints.[/]")
    else:
        console.print("\n[bold red]✗ Unexpected final state.[/]")
        sys.exit(1)


if __name__ == "__main__":
    main()
