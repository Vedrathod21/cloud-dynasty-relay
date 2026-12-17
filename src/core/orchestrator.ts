import { Job, JobStatus, WorkloadType } from '../types/relay';
import { ProviderError } from './exceptions';
import { JobManager } from './job_manager';
import { CheckpointManager } from '../checkpoint/manager';
import { ComputeProviderAdapter } from '../providers/types';
import { ProgressiveWorkload } from '../workloads/progressive';

export class RelayOrchestrator {
  jobs: JobManager;
  checkpoints: CheckpointManager;
  providers: Map<string, ComputeProviderAdapter> = new Map();
  // Active worker RAM state; wiped when a provider crashes/disconnects
  private activeWorkloads: Map<string, ProgressiveWorkload> = new Map();

  constructor(providers: ComputeProviderAdapter[] = [], persistCheckpoints = true) {
    this.jobs = new JobManager();
    this.checkpoints = new CheckpointManager(persistCheckpoints);
    for (const p of providers) {
      this.providers.set(p.name, p);
    }
  }

  registerProvider(provider: ComputeProviderAdapter) {
    this.providers.set(provider.name, provider);
  }

  selectProvider(
    preferred?: string | null,
    minVramGb = 0,
    excludeProvider?: string | null
  ): ComputeProviderAdapter {
    const healthy = Array.from(this.providers.values()).filter((p) => p.checkHealth());
    if (healthy.length === 0) {
      throw new ProviderError('No healthy provider available');
    }

    // 1. Honor explicit preference if healthy and satisfies VRAM requirement
    if (preferred && this.providers.has(preferred)) {
      const p = this.providers.get(preferred)!;
      if (p.checkHealth() && p.getResources().vram_gb >= minVramGb) {
        return p;
      }
    }

    // 2. Match healthy provider meeting VRAM requirement (preferring non-excluded)
    const capable = healthy.filter((p) => p.getResources().vram_gb >= minVramGb);
    const capableOther = capable.find((p) => p.name !== excludeProvider);
    if (capableOther) return capableOther;
    if (capable.length > 0) return capable[0];

    // 3. Fallback to any other healthy provider (e.g. Local CPU sanctuary)
    const otherHealthy = healthy.find((p) => p.name !== excludeProvider);
    if (otherHealthy) return otherHealthy;

    return healthy[0];
  }

  submit(options: {
    workload_type?: WorkloadType | string;
    config?: Record<string, any>;
    total_steps?: number;
    checkpoint_every?: number;
    preferred_provider?: string | null;
    idempotency_key?: string;
    vram_required_gb?: number;
    auto_failover?: boolean;
    seed?: number;
  } = {}): Job {
    const {
      workload_type = 'progressive',
      config = {},
      total_steps = 50,
      checkpoint_every = 5,
      preferred_provider = null,
      idempotency_key,
      vram_required_gb = 0,
      auto_failover = true,
      seed = 42,
    } = options;

    const jobConfig = { ...config, checkpoint_every, seed };
    const job = this.jobs.createJob(workload_type, jobConfig, {
      idempotency_key,
      total_steps,
      vram_required_gb,
      auto_failover,
    });

    this.jobs.transition(job.job_id, JobStatus.QUEUED);
    this.jobs.transition(job.job_id, JobStatus.SCHEDULED);

    const provider = this.selectProvider(preferred_provider, vram_required_gb);
    const worker = provider.registerWorker();
    this.jobs.assignProvider(job.job_id, provider.name, worker.worker_id);
    provider.submitJob(job.job_id, jobConfig);

    // Initialize in-memory worker workload
    const workload = new ProgressiveWorkload(
      total_steps,
      checkpoint_every,
      0,
      seed,
      workload_type
    );
    this.activeWorkloads.set(job.job_id, workload);
    this.jobs.updateProgress(job.job_id, 0, null, workload.getPreview());
    this.jobs.transition(job.job_id, JobStatus.RUNNING, { provider: provider.name });

    return this.jobs.get(job.job_id);
  }

  private getOrRestoreWorkload(job: Job): ProgressiveWorkload {
    const active = this.activeWorkloads.get(job.job_id);
    if (active) {
      return active;
    }
    const latest = this.checkpoints.getLatest(job.job_id);
    let workload: ProgressiveWorkload;
    if (latest) {
      const { state } = this.checkpoints.restoreLatest(job.job_id);
      workload = ProgressiveWorkload.fromState(state, job.config.checkpoint_every ?? 5);
    } else {
      workload = new ProgressiveWorkload(
        job.total_steps,
        job.config.checkpoint_every ?? 5,
        0,
        job.config.seed ?? 42,
        job.workload_type
      );
    }
    this.activeWorkloads.set(job.job_id, workload);
    return workload;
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
    if (job.status === JobStatus.COMPLETED || job.status === JobStatus.CANCELLED) {
      return job;
    }

    const provider = this.providers.get(job.provider!)!;
    const workload = this.getOrRestoreWorkload(job);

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
        // Simulate volatile worker RAM wipe on crash
        this.activeWorkloads.delete(job_id);
        this.jobs.transition(job_id, JobStatus.FAILURE_DETECTED, {
          reason: 'simulated_disconnect',
          provider: provider.name,
          step_at_crash: workload.current_step,
        });
        return this.jobs.get(job_id);
      }

      // Provider health check
      if (!provider.checkHealth()) {
        // Volatile RAM wiped on unexpected disconnect
        this.activeWorkloads.delete(job_id);
        this.jobs.transition(job_id, JobStatus.FAILURE_DETECTED, {
          reason: 'provider_unhealthy',
          provider: provider.name,
          step_at_crash: workload.current_step,
        });
        return this.jobs.get(job_id);
      }

      workload.step();
      stepsDone += 1;
      this.jobs.updateProgress(job_id, workload.current_step, null, workload.getPreview());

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
        this.jobs.updateProgress(
          job_id,
          workload.current_step,
          manifest.checkpoint_id,
          workload.getPreview()
        );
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

  stepOnce(job_id: string, simulate_failure_at: number | null = null): Job {
    return this.runUntil(job_id, { max_steps: 1, simulate_failure_at });
  }

  recover(job_id: string, preferred_provider?: string | null): Job {
    const job = this.jobs.get(job_id);
    const deadProvider = job.provider;
    const stepBeforeRecovery = job.current_step;

    this.jobs.transition(job_id, JobStatus.RECOVERY_PENDING);
    this.jobs.transition(job_id, JobStatus.CHECKPOINT_VALIDATION);

    let manifest;
    let state;
    let skippedCorrupted: string[] = [];
    try {
      const restored = this.checkpoints.restoreLatest(job_id);
      manifest = restored.manifest;
      state = restored.state;
      skippedCorrupted = restored.skippedCorrupted;
    } catch (e) {
      this.jobs.transition(job_id, JobStatus.RECOVERY_FAILED, { reason: 'no_valid_checkpoint' });
      throw e;
    }

    // Track uncommitted steps lost in volatile worker RAM before crash
    const lostSteps = Math.max(0, stepBeforeRecovery - manifest.global_step);
    job.lost_uncheckpointed_steps += lostSteps;

    this.jobs.transition(job_id, JobStatus.PROVIDER_SELECTION, {
      skipped_corrupted: skippedCorrupted,
    });
    const newProvider = this.selectProvider(
      preferred_provider,
      job.vram_required_gb,
      deadProvider
    );
    const worker = newProvider.registerWorker();
    this.jobs.assignProvider(job_id, newProvider.name, worker.worker_id);
    newProvider.submitJob(job_id, job.config);

    this.jobs.transition(job_id, JobStatus.ENVIRONMENT_RESTORATION, {
      target_provider: newProvider.name,
      framework: manifest.framework,
    });

    // Reconstruct workload from verified persistent checkpoint state
    const restoredWorkload = ProgressiveWorkload.fromState(
      state,
      job.config.checkpoint_every ?? 5
    );
    this.activeWorkloads.set(job_id, restoredWorkload);
    job.failover_count += 1;

    this.jobs.transition(job_id, JobStatus.RESUMING, {
      restored_step: manifest.global_step,
      lost_uncheckpointed_steps: lostSteps,
    });
    this.jobs.updateProgress(
      job_id,
      manifest.global_step,
      manifest.checkpoint_id,
      restoredWorkload.getPreview()
    );
    this.jobs.transition(job_id, JobStatus.RUNNING);

    return this.jobs.get(job_id);
  }
}
