"""Central Job Manager — Cloud Dynasty Free-Tier Relay."""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from .state_machine import JobStateMachine, JobStatus
from .exceptions import RelayError, DuplicateJobError


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass
class Job:
    job_id: str
    workload_type: str
    config: Dict[str, Any]
    status: JobStatus = JobStatus.CREATED
    provider: Optional[str] = None
    worker_id: Optional[str] = None
    current_step: int = 0
    total_steps: int = 0
    checkpoint_id: Optional[str] = None
    created_at: str = field(default_factory=_now)
    updated_at: str = field(default_factory=_now)
    metadata: Dict[str, Any] = field(default_factory=dict)
    history: List[Dict[str, Any]] = field(default_factory=list)

    def record(self, event: str, **kwargs: Any) -> None:
        entry = {"event": event, "at": _now(), "status": self.status.value, **kwargs}
        self.history.append(entry)
        self.updated_at = entry["at"]


class JobManager:
    """In-memory job registry with state machine enforcement (MVP).

    Production would back this with PostgreSQL + Redis leases.
    """

    def __init__(self) -> None:
        self._jobs: Dict[str, Job] = {}
        self._machines: Dict[str, JobStateMachine] = {}
        self._idempotency: Dict[str, str] = {}  # key → job_id

    def create_job(
        self,
        workload_type: str,
        config: Dict[str, Any],
        *,
        idempotency_key: Optional[str] = None,
        total_steps: int = 100,
    ) -> Job:
        if idempotency_key and idempotency_key in self._idempotency:
            existing = self._jobs[self._idempotency[idempotency_key]]
            raise DuplicateJobError(
                f"Idempotency key already used by job {existing.job_id}"
            )

        job_id = f"JOB_{uuid.uuid4().hex[:10].upper()}"
        job = Job(
            job_id=job_id,
            workload_type=workload_type,
            config=config,
            total_steps=total_steps,
        )
        self._jobs[job_id] = job
        self._machines[job_id] = JobStateMachine(JobStatus.CREATED)
        job.record("created", workload_type=workload_type)

        if idempotency_key:
            self._idempotency[idempotency_key] = job_id
        return job

    def get(self, job_id: str) -> Job:
        if job_id not in self._jobs:
            raise RelayError(f"Unknown job: {job_id}")
        return self._jobs[job_id]

    def transition(self, job_id: str, new_status: JobStatus, **event_kwargs: Any) -> Job:
        job = self.get(job_id)
        machine = self._machines[job_id]
        machine.transition(new_status)
        job.status = new_status
        job.record(f"transition_to_{new_status.value}", **event_kwargs)
        return job

    def update_progress(
        self, job_id: str, step: int, checkpoint_id: Optional[str] = None
    ) -> Job:
        job = self.get(job_id)
        job.current_step = step
        if checkpoint_id:
            job.checkpoint_id = checkpoint_id
        job.record("progress", step=step, checkpoint_id=checkpoint_id)
        return job

    def assign_provider(self, job_id: str, provider: str, worker_id: str) -> Job:
        job = self.get(job_id)
        job.provider = provider
        job.worker_id = worker_id
        job.record("provider_assigned", provider=provider, worker_id=worker_id)
        return job

    def list_jobs(self) -> List[Job]:
        return list(self._jobs.values())
