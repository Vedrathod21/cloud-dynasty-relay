import { Job, JobHistoryEntry, JobStatus, SwitchingMode } from '../types/relay';
import { DuplicateJobError, RelayError, StaleWorkerError } from './exceptions';
import { JobStateMachine } from './state_machine';

const memoryFallbackStore = new Map<string, string>();

export class JobManager {
  private jobs: Map<string, Job> = new Map();
  private machines: Map<string, JobStateMachine> = new Map();
  private idempotency: Map<string, string> = new Map();
  private persistEnabled: boolean;
  private storageKey: string;

  constructor(persistEnabled = true, storageKey = 'dynasty_relay_jobs_v1') {
    this.persistEnabled = persistEnabled;
    this.storageKey = storageKey;
    if (this.persistEnabled) {
      this.loadFromStorage();
    }
  }

  private loadFromStorage() {
    if (!this.persistEnabled) return;
    try {
      const raw =
        typeof window !== 'undefined' && window.localStorage
          ? localStorage.getItem(this.storageKey)
          : memoryFallbackStore.get(this.storageKey) ?? null;
      if (raw) {
        const parsed: { jobs: [string, Job][]; idempotency: [string, string][] } = JSON.parse(raw);
        this.jobs = new Map(parsed.jobs || []);
        this.idempotency = new Map(parsed.idempotency || []);
        this.machines = new Map();
        for (const [id, job] of this.jobs.entries()) {
          this.machines.set(id, new JobStateMachine(job.status));
        }
      }
    } catch (e) {
      console.warn('Could not restore JobManager from storage', e);
    }
  }

  private persist() {
    if (!this.persistEnabled) return;
    try {
      const payload = JSON.stringify({
        jobs: Array.from(this.jobs.entries()),
        idempotency: Array.from(this.idempotency.entries()),
      });
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(this.storageKey, payload);
      } else {
        memoryFallbackStore.set(this.storageKey, payload);
      }
    } catch (e) {
      console.warn('Could not persist JobManager', e);
    }
  }

  createJob(
    workload_type: string,
    config: Record<string, any>,
    options: {
      idempotency_key?: string;
      total_steps?: number;
      vram_required_gb?: number;
      auto_failover?: boolean;
      switching_mode?: SwitchingMode;
    } = {}
  ): Job {
    const {
      idempotency_key,
      total_steps = 100,
      vram_required_gb = 0,
      auto_failover = true,
      switching_mode = auto_failover ? 'hybrid_auto' : 'manual_approval',
    } = options;

    if (idempotency_key && this.idempotency.has(idempotency_key)) {
      const existingId = this.idempotency.get(idempotency_key)!;
      const existing = this.jobs.get(existingId)!;
      throw new DuplicateJobError(
        `Idempotency key '${idempotency_key}' already used by job ${existing.job_id}`
      );
    }

    const job_id = `JOB_${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
    const now = new Date().toISOString();

    const job: Job = {
      job_id,
      workload_type,
      config,
      status: JobStatus.CREATED,
      provider: null,
      worker_id: null,
      fencing_token: 0,
      current_step: 0,
      total_steps,
      checkpoint_id: null,
      idempotency_key,
      vram_required_gb,
      auto_failover,
      switching_mode,
      pending_approval: null,
      failover_count: 0,
      recovery_time_ms: 0,
      lost_uncheckpointed_steps: 0,
      last_output_preview: 'Initialized — awaiting worker dispatch',
      created_at: now,
      updated_at: now,
      metadata: {},
      history: [
        {
          event: 'created',
          at: now,
          status: JobStatus.CREATED,
          workload_type,
          idempotency_key,
        },
      ],
    };

    this.jobs.set(job_id, job);
    this.machines.set(job_id, new JobStateMachine(JobStatus.CREATED));

    if (idempotency_key) {
      this.idempotency.set(idempotency_key, job_id);
    }
    this.persist();
    return job;
  }

  get(job_id: string): Job {
    const job = this.jobs.get(job_id);
    if (!job) {
      throw new RelayError(`Unknown job: ${job_id}`);
    }
    return job;
  }

  transition(job_id: string, new_status: JobStatus, event_kwargs: Record<string, any> = {}): Job {
    const job = this.get(job_id);
    const machine = this.machines.get(job_id)!;
    machine.transition(new_status);
    job.status = new_status;
    const now = new Date().toISOString();
    job.updated_at = now;
    const entry: JobHistoryEntry = {
      event: `transition_to_${new_status}`,
      at: now,
      status: new_status,
      ...event_kwargs,
    };
    job.history.push(entry);
    this.persist();
    return job;
  }

  updateProgress(
    job_id: string,
    step: number,
    checkpoint_id?: string | null,
    outputPreview?: string
  ): Job {
    const job = this.get(job_id);
    job.current_step = step;
    if (checkpoint_id) {
      job.checkpoint_id = checkpoint_id;
    }
    if (outputPreview !== undefined) {
      job.last_output_preview = outputPreview;
    }
    const now = new Date().toISOString();
    job.updated_at = now;
    job.history.push({
      event: 'progress',
      at: now,
      status: job.status,
      step,
      checkpoint_id,
    });
    this.persist();
    return job;
  }

  assignProvider(job_id: string, provider: string, worker_id: string): Job {
    const job = this.get(job_id);
    job.provider = provider;
    job.worker_id = worker_id;
    job.fencing_token += 1;
    const now = new Date().toISOString();
    job.updated_at = now;
    job.history.push({
      event: 'provider_assigned',
      at: now,
      status: job.status,
      provider,
      worker_id,
      fencing_token: job.fencing_token,
    });
    this.persist();
    return job;
  }

  validateWorkerLease(job_id: string, worker_id: string, fencing_token: number): void {
    const job = this.get(job_id);
    if (job.worker_id !== worker_id || job.fencing_token !== fencing_token) {
      throw new StaleWorkerError(
        `Stale worker '${worker_id}' (token ${fencing_token}) fenced off; active lease is '${job.worker_id}' (token ${job.fencing_token}).`
      );
    }
  }

  save(job: Job) {
    this.jobs.set(job.job_id, job);
    this.persist();
  }

  listJobs(): Job[] {
    return Array.from(this.jobs.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }

  clear() {
    this.jobs.clear();
    this.machines.clear();
    this.idempotency.clear();
    this.persist();
  }
}
