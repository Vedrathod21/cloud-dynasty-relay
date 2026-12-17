"""Checkpoint integrity verification."""

from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Optional

from core.exceptions import CheckpointError


class CheckpointValidator:
    """SHA-256 integrity checks for checkpoint files."""

    def hash_bytes(self, data: bytes) -> str:
        return hashlib.sha256(data).hexdigest()

    def hash_file(self, path: Path) -> str:
        h = hashlib.sha256()
        with path.open("rb") as f:
            for chunk in iter(lambda: f.read(65536), b""):
                h.update(chunk)
        return h.hexdigest()

    def verify(self, path: Path, expected_hash: str) -> bool:
        actual = self.hash_file(path)
        if actual != expected_hash:
            raise CheckpointError(
                f"Integrity failure: expected {expected_hash}, got {actual}"
            )
        return True

    def verify_optional(self, path: Path, expected_hash: Optional[str]) -> bool:
        if expected_hash is None:
            return False
        return self.verify(path, expected_hash)
