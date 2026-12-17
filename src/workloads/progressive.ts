/**
 * Progressive step workload — demo + test target for checkpoint/resume.
 */

export class ProgressiveWorkload {
  total_steps: number;
  checkpoint_every: number;
  current_step: number;
  seed: number;
  completed: boolean;

  constructor(
    total_steps = 100,
    checkpoint_every = 10,
    start_step = 0,
    seed = 42
  ) {
    this.total_steps = total_steps;
    this.checkpoint_every = checkpoint_every;
    this.current_step = start_step;
    this.seed = seed;
    this.completed = start_step >= total_steps;
  }

  step(): Record<string, any> {
    if (this.completed) {
      return this.state();
    }
    this.current_step += 1;
    if (this.current_step >= this.total_steps) {
      this.completed = true;
    }
    return this.state();
  }

  state(): Record<string, any> {
    return {
      current_step: this.current_step,
      total_steps: this.total_steps,
      seed: this.seed,
      completed: this.completed,
      progress_pct: Number((100.0 * (this.current_step / this.total_steps)).toFixed(2)),
    };
  }

  shouldCheckpoint(): boolean {
    return this.current_step > 0 && this.current_step % this.checkpoint_every === 0;
  }

  static fromState(state: Record<string, any>, checkpoint_every = 10): ProgressiveWorkload {
    return new ProgressiveWorkload(
      state.total_steps,
      checkpoint_every,
      state.current_step,
      state.seed ?? 42
    );
  }
}
