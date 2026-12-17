import { Job, JobStatus } from '../types/relay';
import { ProviderError, RecoveryError } from './exceptions';
import { JobManager } from './job_manager';
import { CheckpointManager } from '../checkpoint/manager';
import { ComputeProviderAdapter } from '../providers/types';
import { ProgressiveWorkload } from '../workloads/progressive';

export class RelayOrchestrator {
  jobs: JobManager;
  checkpoints: CheckpointManager;
  providers: Map<string, ComputeProviderAdapter> = new Map();

  constructor(providers: ComputeProviderAdapter[] = []) {
    this.jobs = new JobManager();
    this.checkpoints = new CheckpointManager();
    for (const p of providers) {
      this.providers.set(p.name, p);
    }
  }

  registerProvider(provider: ComputeProviderAdapter) {
    this.providers.set(provider.name, provider);
  }

  selectProvider(preferred?: string | null): ComputeProviderAdapter {
    if (preferred && this.providers.has(preferred)) {
      const p = this.providers.get(preferred)!;
      if (p.checkHealth()) {
        return p;
      }
    }
    for (const p of this.providers.values()) {
      if (p.checkHealth()) {
        return p;
      }
    }
    throw new ProviderError('No healthy provider available');
  }

  submit(options: {
    workload_type?: string;
    config?: Record<string, any>;
    total_steps?: number;
    checkpoint_every?: number;
    preferred_provider?: string | null;
  } = {}): Job {
    const {
      workload_type = 'progressive',
      config = {},
      total_steps = 50,
      checkpoint_every = 5,
      preferred_provider = null,
    } = options;

    config.checkpoint_every = checkpoint_every;
    const job = this.jobs.createJob(workload_type, config, { total_steps });
    this.jobs.transition(job.job_id, JobStatus.QUEUED);
    this.jobs.transition(job.job_id, JobStatus.SCHEDULED);

    const provider = this.selectProvider(preferred_provider);
    const worker = provider.registerWorker();
    this.jobs.assignProvider(job.job_id, provider.name, worker.worker_id);
    provider.submitJob(job.job_id, config);
    this.jobs.transition(job.job_id, JobStatus.RUNNING, { provider: provider.name });
    return this.jobs.get(job.job_id);
  }

  runUntil(
    job_id: string,
    options: {
      max_steps?: number | null;
      simulate_failure_at?: number | null;
    } = {}
  ): Job {
    const { max_steps = null, simulate_failure_at = null } = options;
    const job = this.jobs.get(job_id);
    const provider = this.providers.get(job.provider!)!;

    // Restore from checkpoint if present
    const latest = this.checkpoints.getLatest(job_id);
    let workload: ProgressiveWorkload;
    if (latest) {
      const { state } = this.checkpoints.restoreLatest(job_id);
      workload = ProgressiveWorkload.fromState(
        state,
        job.config.checkpoint_every ?? 5
      );
    } else {
      workload = new ProgressiveWorkload(
        job.total_steps,
        job.config.checkpoint_every ?? 5,
        job.current_step
      );
    }

    let stepsDone = 0;
    while (!workload.completed) {
      if (max_steps !== null && stepsDone >= max_steps) {
        break;
      }

      // Simulated failure injection
      if (simulate_failure_at !== null && workload.current_step + 1 === simulate_failure_at) {
        if ('forceDisconnect' in provider && typeof (provider as any).forceDisconnect === 'function') {
          (provider as any).forceDisconnect();
        }
        this.jobs.transition(job_id, JobStatus.FAILURE_DETECTED, { reason: 'simulated_disconnect' });
        return this.jobs.get(job_id);
      }

      // Health check
      if (!provider.checkHealth()) {
        this.jobs.transition(job_id, JobStatus.FAILURE_DETECTED, { reason: 'provider_unhealthy' });
        return this.jobs.get(job_id);
      }

      workload.step();
      stepsDone += 1;
      this.jobs.updateProgress(job_id, workload.current_step);

      if (workload.shouldCheckpoint() || workload.completed) {
        this.jobs.transition(job_id, JobStatus.CHECKPOINTING);
        const manifest = this.checkpoints.createCheckpoint(
          job_id,
          job.workload_type,
          workload.state(),
          {
            provider: provider.name,
            global_step: workload.current_step,
          }
        );
        this.jobs.updateProgress(job_id, workload.current_step, manifest.checkpoint_id);
        if (!workload.completed) {
          this.jobs.transition(job_id, JobStatus.RUNNING);
        }
      }
    }

    if (workload.completed) {
      this.jobs.transition(job_id, JobStatus.COMPLETED);
    }
    return this.jobs.get(job_id);
  }

  recover(job_id: string, preferred_provider?: string | null): Job {
    this.jobs.transition(job_id, JobStatus.RECOVERY_PENDING);
    this.jobs.transition(job_id, JobStatus.CHECKPOINT_VALIDATION);

    let manifest;
    try {
      const restored = this.checkpoints.restoreLatest(job_id);
      manifest = restored.manifest;
    } catch (e) {
      this.jobs.transition(job_id, JobStatus.RECOVERY_FAILED, { reason: 'no_checkpoint' });
      throw e;
    }

    this.jobs.transition(job_id, JobStatus.PROVIDER_SELECTION);
    const newProvider = this.selectProvider(preferred_provider);
    const worker = newProvider.registerWorker();
    this.jobs.assignProvider(job_id, newProvider.name, worker.worker_id);

    this.jobs.transition(job_id, JobStatus.ENVIRONMENT_RESTORATION);
    this.jobs.transition(job_id, JobStatus.RESUMING, { restored_step: manifest.global_step });
    this.jobs.updateProgress(job_id, manifest.global_step, manifest.checkpoint_id);
    this.jobs.transition(job_id, JobStatus.RUNNING);

    return this.jobs.get(job_id);
  }
}
