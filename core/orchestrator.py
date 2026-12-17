"""Hybrid failover orchestrator — Cloud Dynasty Free-Tier Relay MVP."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional

from checkpoint.manager import CheckpointManager
from core.exceptions import ProviderError, RecoveryError
from core.job_manager import JobManager, Job
from core.state_machine import JobStatus
from providers.base import ComputeProviderAdapter
from workloads.progressive import ProgressiveWorkload


class RelayOrchestrator:
    """Coordinates jobs, checkpoints, providers and recovery."""

    def __init__(
        self,
        storage_root: Path | str = "storage",
        providers: Optional[List[ComputeProviderAdapter]] = None,
    ) -> None:
        self.jobs = JobManager()
        self.checkpoints = CheckpointManager(storage_root)
        self.providers: Dict[str, ComputeProviderAdapter] = {}
        if providers:
            for p in providers:
                self.providers[p.name] = p

    def register_provider(self, provider: ComputeProviderAdapter) -> None:
        self.providers[provider.name] = provider

    def select_provider(self, preferred: Optional[str] = None) -> ComputeProviderAdapter:
        if preferred and preferred in self.providers:
            p = self.providers[preferred]
            if p.check_health():
                return p
        for name, p in self.providers.items():
            if p.check_health():
                return p
        raise ProviderError("No healthy provider available")

    def submit(
        self,
        workload_type: str = "progressive",
        config: Optional[Dict[str, Any]] = None,
        total_steps: int = 50,
        checkpoint_every: int = 5,
        preferred_provider: Optional[str] = None,
    ) -> Job:
        config = config or {}
        config.setdefault("checkpoint_every", checkpoint_every)
        job = self.jobs.create_job(workload_type, config, total_steps=total_steps)
        self.jobs.transition(job.job_id, JobStatus.QUEUED)
        self.jobs.transition(job.job_id, JobStatus.SCHEDULED)

        provider = self.select_provider(preferred_provider)
        worker = provider.register_worker()
        self.jobs.assign_provider(job.job_id, provider.name, worker.worker_id)
        provider.submit_job(job.job_id, config)
        self.jobs.transition(job.job_id, JobStatus.RUNNING, provider=provider.name)
        return self.jobs.get(job.job_id)

    def run_until(
        self,
        job_id: str,
        max_steps: Optional[int] = None,
        simulate_failure_at: Optional[int] = None,
    ) -> Job:
        """Execute progressive workload with automatic checkpointing.

        If simulate_failure_at is set, force provider disconnect at that step
        (useful for demos/tests).
        """
        job = self.jobs.get(job_id)
        provider = self.providers[job.provider]

        # Restore from checkpoint if present
        start_step = 0
        latest = self.checkpoints.get_latest(job_id)
        if latest:
            _, state = self.checkpoints.restore_latest(job_id)
            workload = ProgressiveWorkload.from_state(
                state, checkpoint_every=job.config.get("checkpoint_every", 5)
            )
            start_step = workload.current_step
        else:
            workload = ProgressiveWorkload(
                total_steps=job.total_steps,
                checkpoint_every=job.config.get("checkpoint_every", 5),
            )

        steps_done = 0
        while not workload.completed:
            if max_steps is not None and steps_done >= max_steps:
                break

            # Simulated failure injection
            if simulate_failure_at is not None and workload.current_step + 1 == simulate_failure_at:
                if hasattr(provider, "force_disconnect"):
                    provider.force_disconnect()
                self.jobs.transition(job_id, JobStatus.FAILURE_DETECTED, reason="simulated_disconnect")
                return self.jobs.get(job_id)

            # Health check
            if not provider.check_health():
                self.jobs.transition(job_id, JobStatus.FAILURE_DETECTED, reason="provider_unhealthy")
                return self.jobs.get(job_id)

            workload.step()
            steps_done += 1
            self.jobs.update_progress(job_id, workload.current_step)

            if workload.should_checkpoint() or workload.completed:
                self.jobs.transition(job_id, JobStatus.CHECKPOINTING)
                manifest = self.checkpoints.create_checkpoint(
                    job_id=job_id,
                    workload_type=job.workload_type,
                    state=workload.state(),
                    provider=provider.name,
                    global_step=workload.current_step,
                )
                self.jobs.update_progress(job_id, workload.current_step, manifest.checkpoint_id)
                if not workload.completed:
                    self.jobs.transition(job_id, JobStatus.RUNNING)

        self.jobs.transition(job_id, JobStatus.COMPLETED)
        return self.jobs.get(job_id)

    def recover(self, job_id: str, preferred_provider: Optional[str] = None) -> Job:
        """Full recovery workflow from last verified checkpoint."""
        job = self.jobs.get(job_id)
        if job.status not in (
            JobStatus.FAILURE_DETECTED,
            JobStatus.RECOVERY_PENDING,
            JobStatus.RECOVERY_FAILED,
            JobStatus.PAUSED,
        ):
            # Allow recovery from any non-terminal state for flexibility in MVP
            pass

        self.jobs.transition(job_id, JobStatus.RECOVERY_PENDING)
        self.jobs.transition(job_id, JobStatus.CHECKPOINT_VALIDATION)

        try:
            manifest, state = self.checkpoints.restore_latest(job_id)
        except RecoveryError:
            self.jobs.transition(job_id, JobStatus.RECOVERY_FAILED, reason="no_checkpoint")
            raise

        self.jobs.transition(job_id, JobStatus.PROVIDER_SELECTION)
        new_provider = self.select_provider(preferred_provider)
        worker = new_provider.register_worker()
        self.jobs.assign_provider(job_id, new_provider.name, worker.worker_id)

        self.jobs.transition(job_id, JobStatus.ENVIRONMENT_RESTORATION)
        # In real system: rebuild env, download model weights, etc.
        self.jobs.transition(job_id, JobStatus.RESUMING, restored_step=manifest.global_step)
        self.jobs.update_progress(job_id, manifest.global_step, manifest.checkpoint_id)
        self.jobs.transition(job_id, JobStatus.RUNNING)

        return self.jobs.get(job_id)
