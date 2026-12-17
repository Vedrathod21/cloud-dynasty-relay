"""Checkpoint Manager — atomic commits, latest pointer, recovery.

Cloud Dynasty Free-Tier Relay — Minimum-Loss Checkpoint Engine (MVP).
"""

from __future__ import annotations

import json
import shutil
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

from core.exceptions import CheckpointError, RecoveryError
from .serializer import StateSerializer
from .validator import CheckpointValidator


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass
class CheckpointManifest:
    job_id: str
    checkpoint_id: str
    workload_type: str
    status: str  # "pending" | "verified"
    provider: str
    global_step: int
    framework: str = "generic"
    checkpoint_version: int = 1
    integrity: Dict[str, Any] = field(default_factory=dict)
    created_at: str = field(default_factory=_now)
    metadata: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "CheckpointManifest":
        return cls(**data)


class CheckpointManager:
    """Persistent, integrity-verified checkpoint store.

    Directory layout per job:
        storage/jobs/JOB_xxx/
            checkpoints/
                CKPT_yyy/
                    state.json
                    manifest.json
                latest.json   # points to last verified checkpoint_id
    """

    def __init__(self, root: Path | str = "storage") -> None:
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.serializer = StateSerializer()
        self.validator = CheckpointValidator()

    def _job_dir(self, job_id: str) -> Path:
        d = self.root / "jobs" / job_id
        d.mkdir(parents=True, exist_ok=True)
        return d

    def _ckpt_dir(self, job_id: str, checkpoint_id: str) -> Path:
        d = self._job_dir(job_id) / "checkpoints" / checkpoint_id
        d.mkdir(parents=True, exist_ok=True)
        return d

    def create_checkpoint(
        self,
        job_id: str,
        workload_type: str,
        state: Dict[str, Any],
        *,
        provider: str = "local",
        global_step: int = 0,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> CheckpointManifest:
        """Write checkpoint to temp location, verify, then publish as latest."""
        checkpoint_id = f"CKPT_{uuid.uuid4().hex[:8].upper()}"
        ckpt_path = self._ckpt_dir(job_id, checkpoint_id)
        state_file = ckpt_path / "state.json"
        manifest_file = ckpt_path / "manifest.json"

        # 1. Serialize
        raw = self.serializer.serialize(state)
        digest = self.validator.hash_bytes(raw)

        # 2. Write state
        state_file.write_bytes(raw)

        # 3. Build manifest (still pending)
        manifest = CheckpointManifest(
            job_id=job_id,
            checkpoint_id=checkpoint_id,
            workload_type=workload_type,
            status="pending",
            provider=provider,
            global_step=global_step,
            integrity={"algorithm": "sha256", "hash": digest, "verified": False},
            metadata=metadata or {},
        )
        manifest_file.write_text(json.dumps(manifest.to_dict(), indent=2))

        # 4. Verify on-disk
        self.validator.verify(state_file, digest)

        # 5. Mark verified & publish
        manifest.status = "verified"
        manifest.integrity["verified"] = True
        manifest_file.write_text(json.dumps(manifest.to_dict(), indent=2))

        # 6. Atomic-ish latest pointer (write temp then replace)
        latest_path = self._job_dir(job_id) / "checkpoints" / "latest.json"
        tmp = latest_path.with_suffix(".tmp")
        tmp.write_text(
            json.dumps(
                {
                    "checkpoint_id": checkpoint_id,
                    "global_step": global_step,
                    "updated_at": _now(),
                },
                indent=2,
            )
        )
        tmp.replace(latest_path)

        return manifest

    def get_latest(self, job_id: str) -> Optional[CheckpointManifest]:
        latest_path = self._job_dir(job_id) / "checkpoints" / "latest.json"
        if not latest_path.exists():
            return None
        info = json.loads(latest_path.read_text())
        return self.load_manifest(job_id, info["checkpoint_id"])

    def load_manifest(self, job_id: str, checkpoint_id: str) -> CheckpointManifest:
        path = self._ckpt_dir(job_id, checkpoint_id) / "manifest.json"
        if not path.exists():
            raise CheckpointError(f"Manifest not found: {job_id}/{checkpoint_id}")
        data = json.loads(path.read_text())
        return CheckpointManifest.from_dict(data)

    def load_state(self, job_id: str, checkpoint_id: str) -> Dict[str, Any]:
        """Load and integrity-check state."""
        manifest = self.load_manifest(job_id, checkpoint_id)
        if manifest.status != "verified":
            raise CheckpointError(f"Checkpoint not verified: {checkpoint_id}")

        state_file = self._ckpt_dir(job_id, checkpoint_id) / "state.json"
        expected = manifest.integrity.get("hash")
        self.validator.verify(state_file, expected)
        return self.serializer.deserialize(state_file.read_bytes())

    def restore_latest(self, job_id: str) -> tuple[CheckpointManifest, Dict[str, Any]]:
        """Retrieve last verified checkpoint for recovery."""
        manifest = self.get_latest(job_id)
        if manifest is None:
            raise RecoveryError(f"No verified checkpoint for job {job_id}")
        state = self.load_state(job_id, manifest.checkpoint_id)
        return manifest, state
