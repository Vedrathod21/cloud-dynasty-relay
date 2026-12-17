import { WorkloadType } from '../types/relay';

const LLM_TOKENS = [
  'Checkpoint', 'initialized', 'across', 'external', 'vault.', 'Resuming',
  'distributed', 'inference', 'with', 'deterministic', 'RNG', 'state.',
  'Cross-provider', 'failover', 'preserves', 'KV-cache', 'boundaries',
  'and', 'prevents', 'duplicate', 'generation', 'tokens.', 'Verified',
  'SHA-256', 'manifest', 'committed', 'before', 'handoff', 'to', 'standby',
  'compute', 'worker.', 'Zero', 'committed', 'step', 'loss', 'achieved',
  'under', 'free-tier', 'policy', 'constraints.', 'Completed', 'cleanly.'
];

/**
 * Deterministic multi-workload execution simulator supporting checkpoint/resume
 * with preserved RNG state, optimizer/token buffers, and output continuity.
 */
export class ProgressiveWorkload {
  total_steps: number;
  checkpoint_every: number;
  current_step: number;
  seed: number;
  rng_state: number;
  completed: boolean;
  workload_type: WorkloadType | string;

  // Workload-specific state persisted in checkpoints
  tokens_generated: string[];
  loss_history: number[];
  optimizer_lr: number;
  denoising_sigma: number;

  constructor(
    total_steps = 100,
    checkpoint_every = 10,
    start_step = 0,
    seed = 42,
    workload_type: WorkloadType | string = 'progressive',
    restoredExtra?: {
      rng_state?: number;
      tokens_generated?: string[];
      loss_history?: number[];
      optimizer_lr?: number;
      denoising_sigma?: number;
    }
  ) {
    this.total_steps = total_steps;
    this.checkpoint_every = checkpoint_every;
    this.current_step = start_step;
    this.seed = seed;
    this.workload_type = workload_type;
    this.completed = start_step >= total_steps;

    this.rng_state = restoredExtra?.rng_state ?? ((seed * 1664525 + 1013904223) >>> 0);
    this.tokens_generated = restoredExtra?.tokens_generated ? [...restoredExtra.tokens_generated] : [];
    this.loss_history = restoredExtra?.loss_history ? [...restoredExtra.loss_history] : [];
    this.optimizer_lr = restoredExtra?.optimizer_lr ?? 0.0003;
    this.denoising_sigma = restoredExtra?.denoising_sigma ?? 14.6146;
  }

  private nextDeterministicRand(): number {
    // Linear congruential generator for reproducible cross-provider RNG continuity
    this.rng_state = (this.rng_state * 1664525 + 1013904223) >>> 0;
    return this.rng_state / 4294967296;
  }

  step(): Record<string, any> {
    if (this.completed) {
      return this.state();
    }
    this.current_step += 1;
    const jitter = this.nextDeterministicRand();

    if (this.workload_type === 'llm_generation') {
      const token = LLM_TOKENS[(this.current_step - 1) % LLM_TOKENS.length];
      this.tokens_generated.push(token);
    } else if (this.workload_type === 'pytorch_training') {
      const progress = this.current_step / Math.max(1, this.total_steps);
      const loss = Number((2.4 * Math.exp(-2.6 * progress) + 0.08 + jitter * 0.04).toFixed(4));
      this.loss_history.push(loss);
      this.optimizer_lr = Number((0.0003 * (1 - 0.5 * progress)).toFixed(6));
    } else if (this.workload_type === 'diffusion') {
      const progress = this.current_step / Math.max(1, this.total_steps);
      this.denoising_sigma = Number((14.6146 * Math.pow(1 - progress, 2) + 0.02).toFixed(4));
    }

    if (this.current_step >= this.total_steps) {
      this.completed = true;
    }
    return this.state();
  }

  getPreview(): string {
    if (this.workload_type === 'llm_generation') {
      return this.tokens_generated.length > 0
        ? this.tokens_generated.join(' ')
        : 'Awaiting first token step...';
    }
    if (this.workload_type === 'pytorch_training') {
      const lastLoss = this.loss_history[this.loss_history.length - 1];
      return lastLoss !== undefined
        ? `Epoch Step ${this.current_step} · Train Loss: ${lastLoss} · AdamW LR: ${this.optimizer_lr}`
        : 'Model & optimizer initialized...';
    }
    if (this.workload_type === 'diffusion') {
      return `Latent Denoising Step ${this.current_step}/${this.total_steps} · Sigma: ${this.denoising_sigma} · Seed: ${this.seed}`;
    }
    return `Deterministic Step ${this.current_step}/${this.total_steps} · RNG: 0x${this.rng_state.toString(16)}`;
  }

  state(): Record<string, any> {
    const base: Record<string, any> = {
      workload_type: this.workload_type,
      current_step: this.current_step,
      total_steps: this.total_steps,
      seed: this.seed,
      rng_state: this.rng_state,
      completed: this.completed,
      progress_pct: Number((100.0 * (this.current_step / this.total_steps)).toFixed(2)),
    };

    if (this.workload_type === 'llm_generation') {
      base.kv_sequence_pos = this.current_step;
      base.tokens_generated = [...this.tokens_generated];
    } else if (this.workload_type === 'pytorch_training') {
      base.loss_history = [...this.loss_history];
      base.optimizer_state = { name: 'AdamW', lr: this.optimizer_lr, step: this.current_step };
    } else if (this.workload_type === 'diffusion') {
      base.scheduler = 'DPM++ 2M Karras';
      base.denoising_sigma = this.denoising_sigma;
    }

    return base;
  }

  shouldCheckpoint(): boolean {
    return this.current_step > 0 && this.current_step % this.checkpoint_every === 0;
  }

  static fromState(state: Record<string, any>, checkpoint_every = 10): ProgressiveWorkload {
    return new ProgressiveWorkload(
      state.total_steps,
      checkpoint_every,
      state.current_step,
      state.seed ?? 42,
      state.workload_type ?? 'progressive',
      {
        rng_state: state.rng_state,
        tokens_generated: state.tokens_generated,
        loss_history: state.loss_history,
        optimizer_lr: state.optimizer_state?.lr,
        denoising_sigma: state.denoising_sigma,
      }
    );
  }
}
