import { ComputeProviderAdapter } from './types';
import { ResourceInfo, WorkerInfo } from '../types/relay';

abstract class SimulatedBase extends ComputeProviderAdapter {
  name: string;
  failProbability: number;
  maxStepsBeforeFail: number | null;
  alive: boolean = true;
  workers: Map<string, WorkerInfo> = new Map();
  jobs: Map<string, { status: string; steps: number }> = new Map();

  constructor(name: string, failProbability = 0.0, maxStepsBeforeFail: number | null = null) {
    super();
    this.name = name;
    this.failProbability = failProbability;
    this.maxStepsBeforeFail = maxStepsBeforeFail;
  }

  validateConnection(): boolean {
    return this.alive;
  }

  getProviderInfo(): Record<string, any> {
    return { name: this.name, type: 'simulated', alive: this.alive };
  }

  checkHealth(): boolean {
    return this.alive;
  }

  registerWorker(): WorkerInfo {
    const wid = `${this.name.toUpperCase()}_${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
    const info: WorkerInfo = {
      worker_id: wid,
      provider: this.name,
      status: 'idle',
      resources: this.getResources(),
      last_heartbeat: new Date().toISOString(),
      metadata: {},
    };
    this.workers.set(wid, info);
    return info;
  }

  submitJob(job_id: string, _config: Record<string, any>): string {
    this.jobs.set(job_id, { status: 'RUNNING', steps: 0 });
    return `${this.name}-attempt-${job_id}`;
  }

  getJobStatus(job_id: string): string {
    if (!this.alive) return 'DISCONNECTED';
    return this.jobs.get(job_id)?.status || 'UNKNOWN';
  }

  forceDisconnect() {
    this.alive = false;
  }

  revive() {
    this.alive = true;
  }
}

export class SimulatedColabProvider extends SimulatedBase {
  constructor(failProbability = 0.0, maxStepsBeforeFail: number | null = null) {
    super('colab', failProbability, maxStepsBeforeFail);
  }

  getResources(): ResourceInfo {
    return {
      provider: 'colab',
      cpu_cores: 2,
      ram_gb: 12.0,
      gpu_name: 'Tesla T4 (simulated)',
      gpu_count: 1,
      vram_gb: 16.0,
      available: this.alive,
      notes: 'Simulated Colab Free Tier — max ~12h session, dynamic GPU quota',
    };
  }
}

export class SimulatedKaggleProvider extends SimulatedBase {
  constructor(failProbability = 0.0, maxStepsBeforeFail: number | null = null) {
    super('kaggle', failProbability, maxStepsBeforeFail);
  }

  getResources(): ResourceInfo {
    return {
      provider: 'kaggle',
      cpu_cores: 4,
      ram_gb: 29.0,
      gpu_name: 'Tesla T4 x2 (simulated)',
      gpu_count: 2,
      vram_gb: 16.0,
      available: this.alive,
      notes: 'Simulated Kaggle Free Tier — ~30 GPU-h/week quota, 12h session limit',
    };
  }
}

export class LocalProvider extends ComputeProviderAdapter {
  name = 'local';
  private workers: Map<string, WorkerInfo> = new Map();
  private jobs: Map<string, string> = new Map();

  validateConnection(): boolean {
    return true;
  }

  getProviderInfo(): Record<string, any> {
    return {
      name: this.name,
      platform: 'Browser/Web',
      type: 'local',
    };
  }

  getResources(): ResourceInfo {
    return {
      provider: this.name,
      cpu_cores: 4,
      ram_gb: 8.0,
      gpu_name: null,
      gpu_count: 0,
      vram_gb: 0.0,
      available: true,
      notes: 'Local CPU worker agent (MVP)',
    };
  }

  checkHealth(): boolean {
    return true;
  }

  registerWorker(): WorkerInfo {
    const wid = `LOCAL_${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
    const info: WorkerInfo = {
      worker_id: wid,
      provider: this.name,
      status: 'idle',
      resources: this.getResources(),
      last_heartbeat: new Date().toISOString(),
      metadata: {},
    };
    this.workers.set(wid, info);
    return info;
  }

  submitJob(job_id: string, _config: Record<string, any>): string {
    this.jobs.set(job_id, 'RUNNING');
    return `local-attempt-${job_id}`;
  }

  getJobStatus(job_id: string): string {
    return this.jobs.get(job_id) || 'UNKNOWN';
  }

  terminateJob(job_id: string): boolean {
    if (this.jobs.has(job_id)) {
      this.jobs.set(job_id, 'TERMINATED');
    }
    return true;
  }
}
