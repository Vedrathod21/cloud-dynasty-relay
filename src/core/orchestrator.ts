import { Job, JobStatus, SwitchingMode, WorkloadType } from '../types/relay';
import { ProviderError } from './exceptions';
import { JobManager } from './job_manager';
import { CheckpointManager } from '../checkpoint/manager';
import { ComputeProviderAdapter } from '../providers/types';
import { ProgressiveWorkload } from '../workloads/progressive';

export class RelayOrchestrator {
  jobs: JobManager;
  checkpoints: CheckpointManager;
  providers: Map<string, ComputeProviderAdapter> = new Map();
  private activeWorkloads: Map<string, ProgressiveWorkload> = new Map();

  constructor(providers: ComputeProviderAdapter[] = [], persistState = true) {
    this.jobs = new JobManager(persistState);
    this.checkpoints = new CheckpointManager(persistState);
    for (const p of providers) {
      this.providers.set(p.name, p);
    }
  }

  registerProvider(provider: ComputeProviderAdapter) {
    this.providers.set(provider.name, provider);
  }

  private isExecutionModelCompatible(
    adapter: ComputeProviderAdapter,
    workloadType: string
  ): boolean {
    const res = adapter.getResources();
    // Section 2: Hugging Face Spaces is an app hosting environment, not a general-purpose notebook/training worker
    if (
      res.execution_model === 'app_hosting' &&
      !res.supports_arbitrary_notebooks &&
      (workloadType === 'pytorch_training' ||
        workloadType === 'finetuning' ||
        workloadType === 'python_script' ||
        workloadType === 'data_processing' ||
        workloadType === 'video_generation')
    ) {
      return false;
    }
    return true;
  }

  selectProvider(
    preferred?: string | null,
    minVramGb = 0,
    excludeProvider?: string | null,
    options: { strictVram?: boolean; workloadType?: string } = {}
  ): ComputeProviderAdapter {
    const { strictVram = false, workloadType = 'progressive' } = options;
    const healthy = Array.from(this.providers.values()).filter(
      (p) => p.checkHealth() && this.isExecutionModelCompatible(p, workloadType)
    );
    if (healthy.length === 0) {
      throw new ProviderError('No healthy compatible provider available');
    }

    if (preferred && this.providers.has(preferred)) {
      const p = this.providers.get(preferred)!;
      if (
        p.checkHealth() &&
        this.isExecutionModelCompatible(p, workloadType) &&
        p.getResources().vram_gb >= minVramGb
      ) {
        return p;
      }
      if (strictVram && preferred && p.getResources().vram_gb < minVramGb) {
        // Explicit strict VRAM check rejects under-provisioned preferred worker
        const capable = healthy.filter((cand) => cand.getResources().vram_gb >= minVramGb);
        if (capable.length === 0) {
          throw new ProviderError(
            `Insufficient VRAM: required ${minVramGb}GB, no healthy worker meets requirement`
          );
        }
      }
    }

    const capable = healthy.filter((p) => p.getResources().vram_gb >= minVramGb);
    const capableOther = capable.find((p) => p.name !== excludeProvider);
    if (capableOther) return capableOther;
    if (capable.length > 0) return capable[0];

    if (strictVram) {
      throw new ProviderError(
        `Insufficient VRAM: required ${minVramGb}GB, available providers below threshold`
      );
    }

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
    switching_mode?: SwitchingMode;
    strict_vram?: boolean;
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
      switching_mode = auto_failover ? 'hybrid_auto' : 'manual_approval',
      strict_vram = false,
      seed = 42,
    } = options;

    const jobConfig = { ...config, checkpoint_every, seed, strict_vram };
    const job = this.jobs.createJob(workload_type, jobConfig, {
      idempotency_key,
      total_steps,
      vram_required_gb,
      auto_failover,
      switching_mode,
    });

    this.jobs.transition(job.job_id, JobStatus.QUEUED);
    this.jobs.transition(job.job_id, JobStatus.SCHEDULED);

    const provider = this.selectProvider(preferred_provider, vram_required_gb, null, {
      strictVram: strict_vram,
      workloadType: workload_type,
    });
    const worker = provider.registerWorker();
    this.jobs.assignProvider(job.job_id, provider.name, worker.worker_id);
    provider.submitJob(job.job_id, jobConfig);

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
      worker_id?: string;
      fencing_token?: number;
    } = {}
  ): Job {
    const { max_steps = null, simulate_failure_at = null, worker_id, fencing_token } = options;
    const job = this.jobs.get(job_id);

    if (worker_id !== undefined && fencing_token !== undefined) {
      this.jobs.validateWorkerLease(job_id, worker_id, fencing_token);
    }

    if (
      job.status === JobStatus.COMPLETED ||
      job.status === JobStatus.CANCELLED ||
      job.status === JobStatus.PAUSED
    ) {
      return job;
    }

    const provider = this.providers.get(job.provider!)!;
    const workload = this.getOrRestoreWorkload(job);

    let stepsDone = 0;
    while (!workload.completed) {
      if (max_steps !== null && stepsDone >= max_steps) {
        break;
      }

      if (simulate_failure_at !== null && workload.current_step + 1 === simulate_failure_at) {
        if ('forceDisconnect' in provider && typeof (provider as any).forceDisconnect === 'function') {
          (provider as any).forceDisconnect();
        }
        this.activeWorkloads.delete(job_id);
        this.jobs.transition(job_id, JobStatus.FAILURE_DETECTED, {
          reason: 'simulated_disconnect',
          provider: provider.name,
          step_at_crash: workload.current_step,
        });
        return this.jobs.get(job_id);
      }

      if (!provider.checkHealth()) {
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

  recover(
    job_id: string,
    preferred_provider?: string | null,
    options: { bypassApproval?: boolean } = {}
  ): Job {
    const startMs = performance.now();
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

    const lostSteps = Math.max(0, stepBeforeRecovery - manifest.global_step);
    job.lost_uncheckpointed_steps += lostSteps;

    this.jobs.transition(job_id, JobStatus.PROVIDER_SELECTION, {
      skipped_corrupted: skippedCorrupted,
    });

    let newProvider: ComputeProviderAdapter;
    try {
      newProvider = this.selectProvider(
        preferred_provider,
        job.vram_required_gb,
        deadProvider,
        {
          strictVram: Boolean(job.config.strict_vram),
          workloadType: job.workload_type,
        }
      );
    } catch (e) {
      this.jobs.transition(job_id, JobStatus.RECOVERY_FAILED, { reason: 'no_compatible_provider' });
      throw e;
    }

    // Hybrid Manual Approval Gate (Section 9 & T10)
    const needsApproval =
      !options.bypassApproval &&
      (job.switching_mode === 'manual_approval' ||
        newProvider.getResources().vram_gb < job.vram_required_gb);

    if (needsApproval) {
      const reason =
        newProvider.getResources().vram_gb < job.vram_required_gb
          ? `Downgrade alert: ${newProvider.name} has ${newProvider.getResources().vram_gb}GB VRAM (job requested ${job.vram_required_gb}GB)`
          : `Manual switching approval policy enabled`;
      job.pending_approval = {
        target_provider: newProvider.name,
        reason,
        checkpoint_id: manifest.checkpoint_id,
        restored_step: manifest.global_step,
      };
      this.jobs.transition(job_id, JobStatus.APPROVAL_REQUIRED, {
        target_provider: newProvider.name,
        reason,
      });
      return this.jobs.get(job_id);
    }

    return this.completeRecovery(job, newProvider, manifest, state, lostSteps, startMs);
  }

  approveRecovery(job_id: string, overrideProvider?: string): Job {
    const startMs = performance.now();
    const job = this.jobs.get(job_id);
    if (job.status !== JobStatus.APPROVAL_REQUIRED || !job.pending_approval) {
      throw new ProviderError(`Job ${job_id} is not awaiting recovery approval`);
    }

    const targetName = overrideProvider || job.pending_approval.target_provider;
    const newProvider = this.selectProvider(targetName, 0, job.provider, {
      workloadType: job.workload_type,
    });
    const { manifest, state } = this.checkpoints.restoreLatest(job_id);
    job.pending_approval = null;

    return this.completeRecovery(job, newProvider, manifest, state, 0, startMs);
  }

  denyRecovery(job_id: string): Job {
    const job = this.jobs.get(job_id);
    if (job.status !== JobStatus.APPROVAL_REQUIRED) {
      throw new ProviderError(`Job ${job_id} is not awaiting recovery approval`);
    }
    job.pending_approval = null;
    this.jobs.transition(job_id, JobStatus.PAUSED, { reason: 'manual_approval_denied' });
    return this.jobs.get(job_id);
  }

  private completeRecovery(
    job: Job,
    newProvider: ComputeProviderAdapter,
    manifest: any,
    state: Record<string, any>,
    lostSteps: number,
    startMs: number
  ): Job {
    const worker = newProvider.registerWorker();
    this.jobs.assignProvider(job.job_id, newProvider.name, worker.worker_id);
    newProvider.submitJob(job.job_id, job.config);

    this.jobs.transition(job.job_id, JobStatus.ENVIRONMENT_RESTORATION, {
      target_provider: newProvider.name,
      framework: manifest.framework,
    });

    const restoredWorkload = ProgressiveWorkload.fromState(
      state,
      job.config.checkpoint_every ?? 5
    );
    this.activeWorkloads.set(job.job_id, restoredWorkload);
    job.failover_count += 1;
    job.recovery_time_ms = Math.max(1, Math.round(performance.now() - startMs));

    this.jobs.transition(job.job_id, JobStatus.RESUMING, {
      restored_step: manifest.global_step,
      lost_uncheckpointed_steps: lostSteps,
      fencing_token: job.fencing_token,
    });
    this.jobs.updateProgress(
      job.job_id,
      manifest.global_step,
      manifest.checkpoint_id,
      restoredWorkload.getPreview()
    );
    this.jobs.transition(job.job_id, JobStatus.RUNNING);

    return this.jobs.get(job.job_id);
  }
}
