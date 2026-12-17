"""Provider-independent adapter interface — Cloud Dynasty Free-Tier Relay."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Dict, Optional


@dataclass
class ResourceInfo:
    provider: str
    cpu_cores: int = 0
    ram_gb: float = 0.0
    gpu_name: Optional[str] = None
    gpu_count: int = 0
    vram_gb: float = 0.0
    available: bool = True
    notes: str = ""


@dataclass
class WorkerInfo:
    worker_id: str
    provider: str
    status: str = "idle"  # idle | busy | offline | error
    resources: Optional[ResourceInfo] = None
    last_heartbeat: Optional[str] = None
    metadata: Dict[str, Any] = field(default_factory=dict)


class ComputeProviderAdapter(ABC):
    """Standard interface every provider must implement."""

    name: str = "base"

    @abstractmethod
    def validate_connection(self) -> bool:
        ...

    @abstractmethod
    def get_provider_info(self) -> Dict[str, Any]:
        ...

    @abstractmethod
    def get_resources(self) -> ResourceInfo:
        ...

    @abstractmethod
    def check_health(self) -> bool:
        ...

    @abstractmethod
    def register_worker(self) -> WorkerInfo:
        ...

    @abstractmethod
    def submit_job(self, job_id: str, config: Dict[str, Any]) -> str:
        """Return worker-side execution token / attempt id."""
        ...

    @abstractmethod
    def get_job_status(self, job_id: str) -> str:
        ...

    def terminate_job(self, job_id: str) -> bool:
        return True
