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
 * Deterministic multi-workload execution adapter supporting checkpoint/resume
 * across all 7 Universal Workload categories with preserved RNG, optimizer,
 * latent, frame, task, and partition states.
 */
export class ProgressiveWorkload {
  total_steps: number;
  checkpoint_every: number;
  current_step: number;
  seed: number;
  rng_state: number;
  completed: boolean;
  workload_type: WorkloadType | string;

  // Workload-specific portable state persisted in checkpoints
  tokens_generated: string[];
  loss_history: number[];
  optimizer_lr: number;
  denoising_sigma: number;
  completed_frames: number;
  completed_partitions: string[];
  completed_tasks: string[];
  lora_rank: number;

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
      completed_frames?: number;
      completed_partitions?: string[];
      completed_tasks?: string[];
      lora_rank?: number;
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
    this.completed_frames = restoredExtra?.completed_frames ?? start_step;
    this.completed_partitions = restoredExtra?.completed_partitions ? [...restoredExtra.completed_partitions] : [];
    this.completed_tasks = restoredExtra?.completed_tasks ? [...restoredExtra.completed_tasks] : [];
    this.lora_rank = restoredExtra?.lora_rank ?? 16;
  }

  private nextDeterministicRand(): number {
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
    } else if (this.workload_type === 'pytorch_training' || this.workload_type === 'finetuning') {
      const progress = this.current_step / Math.max(1, this.total_steps);
      const loss = Number((2.4 * Math.exp(-2.6 * progress) + 0.08 + jitter * 0.04).toFixed(4));
      this.loss_history.push(loss);
      this.optimizer_lr = Number((0.0003 * (1 - 0.5 * progress)).toFixed(6));
    } else if (this.workload_type === 'image_generation') {
      const progress = this.current_step / Math.max(1, this.total_steps);
      this.denoising_sigma = Number((14.6146 * Math.pow(1 - progress, 2) + 0.02).toFixed(4));
    } else if (this.workload_type === 'video_generation') {
      this.completed_frames = this.current_step * 4;
    } else if (this.workload_type === 'data_processing') {
      this.completed_partitions.push(`part_${String(this.current_step).padStart(4, '0')}`);
    } else if (this.workload_type === 'python_script') {
      this.completed_tasks.push(`task_${this.current_step}`);
    }

    if (this.current_step >= this.total_steps) {
      this.completed = true;
    }
    return this.state();
  }

  getPreview(): string {
    switch (this.workload_type) {
      case 'llm_generation':
        return this.tokens_generated.length > 0
          ? this.tokens_generated.join(' ')
          : 'Awaiting first token step...';
      case 'pytorch_training': {
        const lastLoss = this.loss_history[this.loss_history.length - 1];
        return lastLoss !== undefined
          ? `Global Step ${this.current_step} · Train Loss: ${lastLoss} · AdamW LR: ${this.optimizer_lr}`
          : 'Model & AdamW optimizer initialized...';
      }
      case 'finetuning': {
        const lastLoss = this.loss_history[this.loss_history.length - 1];
        return lastLoss !== undefined
          ? `LoRA (r=${this.lora_rank}) Step ${this.current_step} · Loss: ${lastLoss} · LR: ${this.optimizer_lr}`
          : `LoRA Adapter (r=${this.lora_rank}) initialized...`;
      }
      case 'image_generation':
        return `SDXL Latent Step ${this.current_step}/${this.total_steps} · Sigma: ${this.denoising_sigma} · Seed: ${this.seed}`;
      case 'video_generation':
        return `Frame Index ${this.completed_frames}/${this.total_steps * 4} · Chunk Boundary Synced · Seed: ${this.seed}`;
      case 'data_processing':
        return `Processed ${this.completed_partitions.length}/${this.total_steps} partitions (Latest: ${
          this.completed_partitions[this.completed_partitions.length - 1] || 'none'
        })`;
      case 'python_script':
        return `Executed ${this.completed_tasks.length}/${this.total_steps} idempotent tasks (RNG: 0x${this.rng_state.toString(16)})`;
      default:
        return `Deterministic Step ${this.current_step}/${this.total_steps} · RNG: 0x${this.rng_state.toString(16)}`;
    }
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
    } else if (this.workload_type === 'finetuning') {
      base.adapter_type = 'LoRA';
      base.lora_rank = this.lora_rank;
      base.loss_history = [...this.loss_history];
      base.optimizer_state = { name: 'AdamW8bit', lr: this.optimizer_lr, step: this.current_step };
    } else if (this.workload_type === 'image_generation') {
      base.model_revision = 'sdxl-base-1.0';
      base.scheduler = 'DPM++ 2M Karras';
      base.denoising_sigma = this.denoising_sigma;
    } else if (this.workload_type === 'video_generation') {
      base.current_frame_index = this.completed_frames;
      base.chunk_size = 4;
      base.av_sync = 'locked';
    } else if (this.workload_type === 'data_processing') {
      base.dataset_revision = 'v2.1';
      base.completed_partitions = [...this.completed_partitions];
    } else if (this.workload_type === 'python_script') {
      base.completed_task_ids = [...this.completed_tasks];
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
        completed_frames: state.current_frame_index,
        completed_partitions: state.completed_partitions,
        completed_tasks: state.completed_task_ids,
        lora_rank: state.lora_rank,
      }
    );
  }
}
