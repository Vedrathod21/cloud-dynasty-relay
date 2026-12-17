"""Transactional job lifecycle state machine."""

from enum import Enum
from typing import Set


class JobStatus(str, Enum):
    CREATED = "CREATED"
    QUEUED = "QUEUED"
    SCHEDULED = "SCHEDULED"
    RUNNING = "RUNNING"
    CHECKPOINTING = "CHECKPOINTING"
    FAILURE_DETECTED = "FAILURE_DETECTED"
    RECOVERY_PENDING = "RECOVERY_PENDING"
    CHECKPOINT_VALIDATION = "CHECKPOINT_VALIDATION"
    PROVIDER_SELECTION = "PROVIDER_SELECTION"
    APPROVAL_REQUIRED = "APPROVAL_REQUIRED"
    ENVIRONMENT_RESTORATION = "ENVIRONMENT_RESTORATION"
    RESUMING = "RESUMING"
    COMPLETED = "COMPLETED"
    PAUSED = "PAUSED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"
    RECOVERY_FAILED = "RECOVERY_FAILED"
    WAITING_FOR_PROVIDER = "WAITING_FOR_PROVIDER"
    MANUAL_INTERVENTION_REQUIRED = "MANUAL_INTERVENTION_REQUIRED"


# Allowed transitions (from → set of valid next states)
TRANSITIONS: dict[JobStatus, Set[JobStatus]] = {
    JobStatus.CREATED: {JobStatus.QUEUED, JobStatus.CANCELLED},
    JobStatus.QUEUED: {JobStatus.SCHEDULED, JobStatus.CANCELLED, JobStatus.PAUSED},
    JobStatus.SCHEDULED: {JobStatus.RUNNING, JobStatus.WAITING_FOR_PROVIDER, JobStatus.CANCELLED},
    JobStatus.RUNNING: {
        JobStatus.CHECKPOINTING,
        JobStatus.FAILURE_DETECTED,
        JobStatus.COMPLETED,
        JobStatus.CANCELLED,
        JobStatus.PAUSED,
    },
    JobStatus.CHECKPOINTING: {JobStatus.RUNNING, JobStatus.FAILURE_DETECTED, JobStatus.COMPLETED},
    JobStatus.FAILURE_DETECTED: {
        JobStatus.RECOVERY_PENDING,
        JobStatus.FAILED,
        JobStatus.MANUAL_INTERVENTION_REQUIRED,
    },
    JobStatus.RECOVERY_PENDING: {
        JobStatus.CHECKPOINT_VALIDATION,
        JobStatus.RECOVERY_FAILED,
        JobStatus.PAUSED,
    },
    JobStatus.CHECKPOINT_VALIDATION: {
        JobStatus.PROVIDER_SELECTION,
        JobStatus.RECOVERY_FAILED,
        JobStatus.MANUAL_INTERVENTION_REQUIRED,
    },
    JobStatus.PROVIDER_SELECTION: {
        JobStatus.APPROVAL_REQUIRED,
        JobStatus.ENVIRONMENT_RESTORATION,
        JobStatus.WAITING_FOR_PROVIDER,
        JobStatus.RECOVERY_FAILED,
    },
    JobStatus.APPROVAL_REQUIRED: {
        JobStatus.ENVIRONMENT_RESTORATION,
        JobStatus.PAUSED,
        JobStatus.CANCELLED,
    },
    JobStatus.ENVIRONMENT_RESTORATION: {
        JobStatus.RESUMING,
        JobStatus.RECOVERY_FAILED,
    },
    JobStatus.RESUMING: {
        JobStatus.RUNNING,
        JobStatus.RECOVERY_FAILED,
        JobStatus.COMPLETED,
    },
    JobStatus.COMPLETED: set(),
    JobStatus.PAUSED: {JobStatus.QUEUED, JobStatus.RECOVERY_PENDING, JobStatus.CANCELLED},
    JobStatus.FAILED: set(),
    JobStatus.CANCELLED: set(),
    JobStatus.RECOVERY_FAILED: {
        JobStatus.RECOVERY_PENDING,
        JobStatus.MANUAL_INTERVENTION_REQUIRED,
        JobStatus.FAILED,
    },
    JobStatus.WAITING_FOR_PROVIDER: {
        JobStatus.SCHEDULED,
        JobStatus.PROVIDER_SELECTION,
        JobStatus.PAUSED,
        JobStatus.CANCELLED,
    },
    JobStatus.MANUAL_INTERVENTION_REQUIRED: {
        JobStatus.RECOVERY_PENDING,
        JobStatus.CANCELLED,
        JobStatus.FAILED,
    },
}


class JobStateMachine:
    """Enforces legal job state transitions."""

    def __init__(self, initial: JobStatus = JobStatus.CREATED):
        self.status = initial

    def can_transition(self, new_status: JobStatus) -> bool:
        return new_status in TRANSITIONS.get(self.status, set())

    def transition(self, new_status: JobStatus) -> JobStatus:
        if not self.can_transition(new_status):
            raise ValueError(
                f"Illegal transition: {self.status.value} → {new_status.value}"
            )
        self.status = new_status
        return self.status
