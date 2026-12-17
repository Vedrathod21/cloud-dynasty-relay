"""Simulated Colab & Kaggle providers for testing failover without real sessions.

These emulate free-tier constraints and failure modes for unit/integration tests
and demos. They do NOT control real Colab/Kaggle runtimes.
"""

from __future__ import annotations

import random
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from .base import ComputeProviderAdapter, ResourceInfo, WorkerInfo


class _SimulatedBase(ComputeProviderAdapter):
    def __init__(
        self,
        name: str,
        *,
        fail_probability: float = 0.0,
        max_steps_before_fail: Optional[int] = None,
    ) -> None:
        self.name = name
        self.fail_probability = fail_probability
        self.max_steps_before_fail = max_steps_before_fail
        self._workers: Dict[str, WorkerInfo] = {}
        self._jobs: Dict[str, Dict[str, Any]] = {}
        self._alive = True

    def validate_connection(self) -> bool:
        return self._alive

    def get_provider_info(self) -> Dict[str, Any]:
        return {"name": self.name, "type": "simulated", "alive": self._alive}

    def check_health(self) -> bool:
        return self._alive

    def register_worker(self) -> WorkerInfo:
        wid = f"{self.name.upper()}_{uuid.uuid4().hex[:8].upper()}"
        info = WorkerInfo(
            worker_id=wid,
            provider=self.name,
            status="idle",
            resources=self.get_resources(),
            last_heartbeat=datetime.now(timezone.utc).isoformat(),
        )
        self._workers[wid] = info
        return info

    def submit_job(self, job_id: str, config: Dict[str, Any]) -> str:
        self._jobs[job_id] = {"status": "RUNNING", "steps": 0}
        return f"{self.name}-attempt-{job_id}"

    def get_job_status(self, job_id: str) -> str:
        if not self._alive:
            return "DISCONNECTED"
        return self._jobs.get(job_id, {}).get("status", "UNKNOWN")

    def simulate_step(self, job_id: str) -> bool:
        """Advance one step; return False if this provider should fail."""
        if not self._alive:
            return False
        job = self._jobs.get(job_id)
        if not job:
            return False
        job["steps"] += 1
        if self.max_steps_before_fail and job["steps"] >= self.max_steps_before_fail:
            self._alive = False
            job["status"] = "DISCONNECTED"
            return False
        if random.random() < self.fail_probability:
            self._alive = False
            job["status"] = "DISCONNECTED"
            return False
        return True

    def force_disconnect(self) -> None:
        self._alive = False

    def revive(self) -> None:
        self._alive = True


class SimulatedColabProvider(_SimulatedBase):
    """Emulates free Colab: T4-class, ~12h session ceiling, idle risk."""

    def __init__(self, **kwargs: Any) -> None:
        super().__init__("colab", **kwargs)

    def get_resources(self) -> ResourceInfo:
        return ResourceInfo(
            provider="colab",
            cpu_cores=2,
            ram_gb=12.0,
            gpu_name="Tesla T4 (simulated)",
            gpu_count=1,
            vram_gb=16.0,
            available=self._alive,
            notes="Simulated free Colab — max ~12h, dynamic GPU quota",
        )


class SimulatedKaggleProvider(_SimulatedBase):
    """Emulates free Kaggle: dual T4, ~30 GPU-hours/week, 12h session."""

    def __init__(self, **kwargs: Any) -> None:
        super().__init__("kaggle", **kwargs)

    def get_resources(self) -> ResourceInfo:
        return ResourceInfo(
            provider="kaggle",
            cpu_cores=4,
            ram_gb=29.0,
            gpu_name="Tesla T4 x2 (simulated)",
            gpu_count=2,
            vram_gb=16.0,
            available=self._alive,
            notes="Simulated free Kaggle — ~30 GPU-h/week, 12h session",
        )
