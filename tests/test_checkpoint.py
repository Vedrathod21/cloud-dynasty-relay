"""Checkpoint engine unit tests — must pass for release."""

from pathlib import Path

import pytest

from checkpoint.manager import CheckpointManager
from core.exceptions import CheckpointError, RecoveryError


def test_create_and_restore(tmp_path: Path):
    mgr = CheckpointManager(tmp_path)
    state = {"current_step": 42, "total_steps": 100, "seed": 7, "completed": False}

    manifest = mgr.create_checkpoint(
        job_id="JOB_TEST01",
        workload_type="progressive",
        state=state,
        provider="local",
        global_step=42,
    )
    assert manifest.status == "verified"
    assert manifest.integrity["verified"] is True
    assert manifest.global_step == 42

    latest = mgr.get_latest("JOB_TEST01")
    assert latest is not None
    assert latest.checkpoint_id == manifest.checkpoint_id

    loaded = mgr.load_state("JOB_TEST01", manifest.checkpoint_id)
    assert loaded["current_step"] == 42
    assert loaded["seed"] == 7


def test_integrity_failure(tmp_path: Path):
    mgr = CheckpointManager(tmp_path)
    state = {"current_step": 10, "total_steps": 50, "seed": 1, "completed": False}
    manifest = mgr.create_checkpoint("JOB_X", "progressive", state, global_step=10)

    # Corrupt the state file
    state_file = tmp_path / "jobs" / "JOB_X" / "checkpoints" / manifest.checkpoint_id / "state.json"
    state_file.write_text('{"tampered": true}')

    with pytest.raises(CheckpointError):
        mgr.load_state("JOB_X", manifest.checkpoint_id)


def test_no_checkpoint_raises(tmp_path: Path):
    mgr = CheckpointManager(tmp_path)
    with pytest.raises(RecoveryError):
        mgr.restore_latest("JOB_NONE")


def test_multiple_checkpoints_latest(tmp_path: Path):
    mgr = CheckpointManager(tmp_path)
    for step in (10, 20, 30):
        mgr.create_checkpoint(
            "JOB_MULTI",
            "progressive",
            {"current_step": step, "total_steps": 100, "seed": 0, "completed": False},
            global_step=step,
        )
    latest = mgr.get_latest("JOB_MULTI")
    assert latest.global_step == 30
