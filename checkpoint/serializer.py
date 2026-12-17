"""Workload state serialization — Cloud Dynasty Free-Tier Relay."""

from __future__ import annotations

import json
from typing import Any, Dict


class StateSerializer:
    """Serialize / deserialize supported workload state.

    MVP supports a progressive "step" workload and generic dict payloads.
    Production adapters would handle PyTorch state_dict, safetensors, etc.
    """

    def serialize(self, state: Dict[str, Any]) -> bytes:
        # Ensure deterministic JSON for hashing
        payload = json.dumps(state, sort_keys=True, separators=(",", ":"))
        return payload.encode("utf-8")

    def deserialize(self, data: bytes) -> Dict[str, Any]:
        return json.loads(data.decode("utf-8"))
