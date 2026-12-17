"""Local PC / Local GPU provider adapter."""

from __future__ import annotations

import platform
import uuid
from datetime import datetime, timezone
from typing import Any, Dict

from .base import ComputeProviderAdapter, ResourceInfo, WorkerInfo


class LocalProvider(ComputeProviderAdapter):
    name = "local"

    def __init__(self) -> None:
        self._workers: Dict[str, WorkerInfo] = {}
        self._jobs: Dict[str, str] = {}  # job_id → status

    def validate_connection(self) -> bool:
        return True

    def get_provider_info(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "platform": platform.system(),
            "python": platform.python_version(),
            "type": "local",
        }

    def get_resources(self) -> ResourceInfo:
        # MVP: no real GPU probe (optional torch later)
        return ResourceInfo(
            provider=self.name,
            cpu_cores=4,
            ram_gb=8.0,
            gpu_name=None,
            gpu_count=0,
            vram_gb=0.0,
            available=True,
            notes="Local CPU worker (MVP)",
        )

    def check_health(self) -> bool:
        return True

    def register_worker(self) -> WorkerInfo:
        wid = f"LOCAL_{uuid.uuid4().hex[:8].upper()}"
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
        self._jobs[job_id] = "RUNNING"
        return f"local-attempt-{job_id}"

    def get_job_status(self, job_id: str) -> str:
        return self._jobs.get(job_id, "UNKNOWN")

    def terminate_job(self, job_id: str) -> bool:
        if job_id in self._jobs:
            self._jobs[job_id] = "TERMINATED"
        return True
