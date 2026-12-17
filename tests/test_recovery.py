"""End-to-end recovery tests with simulated providers."""

from pathlib import Path

from core.orchestrator import RelayOrchestrator
from core.state_machine import JobStatus
from providers.local import LocalProvider
from providers.simulated import SimulatedColabProvider, SimulatedKaggleProvider


def test_interrupt_and_recover(tmp_path: Path):
    colab = SimulatedColabProvider()
    kaggle = SimulatedKaggleProvider()
    local = LocalProvider()

    orch = RelayOrchestrator(storage_root=tmp_path, providers=[colab, kaggle, local])

    job = orch.submit(total_steps=40, checkpoint_every=5, preferred_provider="colab")
    assert job.status == JobStatus.RUNNING
    assert job.provider == "colab"

    # Run until step 15 then force failure
    job = orch.run_until(job.job_id, simulate_failure_at=15)
    assert job.status == JobStatus.FAILURE_DETECTED
    assert job.current_step == 14  # last completed before failure injection

    # Latest checkpoint should be at step 10
    latest = orch.checkpoints.get_latest(job.job_id)
    assert latest is not None
    assert latest.global_step == 10

    # Recover onto Kaggle
    job = orch.recover(job.job_id, preferred_provider="kaggle")
    assert job.status == JobStatus.RUNNING
    assert job.provider == "kaggle"
    assert job.current_step == 10

    # Finish the remaining work
    job = orch.run_until(job.job_id)
    assert job.status == JobStatus.COMPLETED
    assert job.current_step == 40


def test_full_local_run(tmp_path: Path):
    local = LocalProvider()
    orch = RelayOrchestrator(storage_root=tmp_path, providers=[local])
    job = orch.submit(total_steps=20, checkpoint_every=5, preferred_provider="local")
    job = orch.run_until(job.job_id)
    assert job.status == JobStatus.COMPLETED
    assert job.current_step == 20

    latest = orch.checkpoints.get_latest(job.job_id)
    assert latest.global_step == 20
