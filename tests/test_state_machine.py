"""Job state machine tests."""

import pytest

from core.state_machine import JobStateMachine, JobStatus


def test_happy_path():
    sm = JobStateMachine()
    assert sm.status == JobStatus.CREATED
    sm.transition(JobStatus.QUEUED)
    sm.transition(JobStatus.SCHEDULED)
    sm.transition(JobStatus.RUNNING)
    sm.transition(JobStatus.CHECKPOINTING)
    sm.transition(JobStatus.RUNNING)
    sm.transition(JobStatus.COMPLETED)
    assert sm.status == JobStatus.COMPLETED


def test_illegal_transition():
    sm = JobStateMachine()
    with pytest.raises(ValueError):
        sm.transition(JobStatus.COMPLETED)


def test_recovery_path():
    sm = JobStateMachine(JobStatus.RUNNING)
    sm.transition(JobStatus.FAILURE_DETECTED)
    sm.transition(JobStatus.RECOVERY_PENDING)
    sm.transition(JobStatus.CHECKPOINT_VALIDATION)
    sm.transition(JobStatus.PROVIDER_SELECTION)
    sm.transition(JobStatus.ENVIRONMENT_RESTORATION)
    sm.transition(JobStatus.RESUMING)
    sm.transition(JobStatus.RUNNING)
    assert sm.status == JobStatus.RUNNING
