"""Progressive step workload — demo + test target for checkpoint/resume.

Simulates a long-running generation / training loop that can be interrupted
and resumed from the last verified checkpoint with zero loss of committed steps.
"""

from __future__ import annotations

from typing import Any, Dict, Optional


class ProgressiveWorkload:
    """Simple deterministic progress counter with configurable total steps."""

    def __init__(
        self,
        total_steps: int = 100,
        checkpoint_every: int = 10,
        start_step: int = 0,
        seed: int = 42,
    ) -> None:
        self.total_steps = total_steps
        self.checkpoint_every = checkpoint_every
        self.current_step = start_step
        self.seed = seed
        self.completed = False

    def step(self) -> Dict[str, Any]:
        if self.completed:
            return self.state()
        self.current_step += 1
        if self.current_step >= self.total_steps:
            self.completed = True
        return self.state()

    def state(self) -> Dict[str, Any]:
        return {
            "current_step": self.current_step,
            "total_steps": self.total_steps,
            "seed": self.seed,
            "completed": self.completed,
            "progress_pct": round(100.0 * self.current_step / self.total_steps, 2),
        }

    def should_checkpoint(self) -> bool:
        return self.current_step > 0 and self.current_step % self.checkpoint_every == 0

    @classmethod
    def from_state(cls, state: Dict[str, Any], checkpoint_every: int = 10) -> "ProgressiveWorkload":
        return cls(
            total_steps=state["total_steps"],
            checkpoint_every=checkpoint_every,
            start_step=state["current_step"],
            seed=state.get("seed", 42),
        )
