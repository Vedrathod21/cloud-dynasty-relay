import { ComputeProviderAdapter } from './types';
import { ResourceInfo, WorkerInfo } from '../types/relay';

abstract class SimulatedBase extends ComputeProviderAdapter {
  name: string;
  failProbability: number;
  maxStepsBeforeFail: number | null;
  alive: boolean = true;
  quotaExhausted: boolean = false;
  workers: Map<string, WorkerInfo> = new Map();
  jobs: Map<string, { status: string; steps: number }> = new Map();

  constructor(name: string, failProbability = 0.0, maxStepsBeforeFail: number | null = null) {
    super();
    this.name = name;
    this.failProbability = failProbability;
    this.maxStepsBeforeFail = maxStepsBeforeFail;
  }

  validateConnection(): boolean {
    return this.alive && !this.quotaExhausted;
  }

  getProviderInfo(): Record<string, any> {
    return {
      name: this.name,
      type: 'simulated',
      alive: this.alive,
      quotaExhausted: this.quotaExhausted,
    };
  }

  checkHealth(): boolean {
    return this.alive && !this.quotaExhausted;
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
    if (this.quotaExhausted) return 'QUOTA_EXHAUSTED';
    return this.jobs.get(job_id)?.status || 'UNKNOWN';
  }

  forceDisconnect() {
    this.alive = false;
  }

  exhaustQuota() {
    this.quotaExhausted = true;
  }

  revive() {
    this.alive = true;
    this.quotaExhausted = false;
  }
}

export class SimulatedColabProvider extends SimulatedBase {
  constructor(failProbability = 0.0, maxStepsBeforeFail: number | null = null) {
    super('colab', failProbability, maxStepsBeforeFail);
  }

  getResources(): ResourceInfo {
    return {
      provider: 'colab',
      display_name: 'Google Colab (Free Tier)',
      execution_model: 'notebook_worker',
      supports_arbitrary_notebooks: true,
      cpu_cores: 2,
      ram_gb: 12.7,
      gpu_name: 'NVIDIA Tesla T4',
      gpu_count: 1,
      vram_gb: 15.0,
      available: this.alive && !this.quotaExhausted,
      session_limit_hours: 12,
      weekly_quota_hours: null,
      quota_used_hours: this.quotaExhausted ? 12.0 : 2.4,
      policy_compliant: true,
      compliance_note:
        'User-started notebook worker pointed at external Drive/S3 checkpoint vault. No CAPTCHA or idle keep-alive bypass.',
      notes: 'Dynamic GPU quota · ~90m idle / ~12h max session ceiling',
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
      display_name: 'Kaggle Notebooks (Free GPU)',
      execution_model: 'notebook_worker',
      supports_arbitrary_notebooks: true,
      cpu_cores: 4,
      ram_gb: 29.0,
      gpu_name: 'NVIDIA Tesla T4 x2',
      gpu_count: 2,
      vram_gb: 30.0,
      available: this.alive && !this.quotaExhausted,
      session_limit_hours: 12,
      weekly_quota_hours: 30,
      quota_used_hours: this.quotaExhausted ? 30.0 : 6.5,
      policy_compliant: true,
      compliance_note:
        'Permitted API/notebook execution within 30 GPU-h/week cap. No multi-account rotation.',
      notes: '30 GPU-h/week quota · 12h interactive / 9h commit cap',
    };
  }
}

export class SimulatedLightningProvider extends SimulatedBase {
  constructor(failProbability = 0.0, maxStepsBeforeFail: number | null = null) {
    super('lightning', failProbability, maxStepsBeforeFail);
  }

  getResources(): ResourceInfo {
    return {
      provider: 'lightning',
      display_name: 'Lightning AI Studio (Free Credits)',
      execution_model: 'studio_worker',
      supports_arbitrary_notebooks: true,
      cpu_cores: 4,
      ram_gb: 16.0,
      gpu_name: 'NVIDIA L4 / T4',
      gpu_count: 1,
      vram_gb: 16.0,
      available: this.alive && !this.quotaExhausted,
      session_limit_hours: 4,
      weekly_quota_hours: 22,
      quota_used_hours: this.quotaExhausted ? 22.0 : 3.0,
      policy_compliant: true,
      compliance_note:
        'Operates within monthly free credit allocation via standard Lightning Studio workspace.',
      notes: '22 GPU-h/month free credits · 4h continuous studio limit',
    };
  }
}

export class SimulatedHuggingFaceSpacesProvider extends SimulatedBase {
  constructor(failProbability = 0.0, maxStepsBeforeFail: number | null = null) {
    super('huggingface', failProbability, maxStepsBeforeFail);
  }

  getResources(): ResourceInfo {
    return {
      provider: 'huggingface',
      display_name: 'Hugging Face Spaces (App Host)',
      execution_model: 'app_hosting',
      supports_arbitrary_notebooks: false,
      cpu_cores: 2,
      ram_gb: 16.0,
      gpu_name: 'CPU Basic (ZeroGPU optional)',
      gpu_count: 0,
      vram_gb: 0.0,
      available: this.alive && !this.quotaExhausted,
      session_limit_hours: null,
      weekly_quota_hours: null,
      quota_used_hours: 0,
      policy_compliant: true,
      compliance_note:
        'Treated strictly as an application/inference hosting environment — NOT scheduled as a general-purpose notebook training worker.',
      notes: 'App hosting / Gradio inference endpoint only (non-notebook)',
    };
  }
}

export class LocalProvider extends ComputeProviderAdapter {
  name = 'local';
  private workers: Map<string, WorkerInfo> = new Map();
  private jobs: Map<string, string> = new Map();
  alive = true;

  validateConnection(): boolean {
    return this.alive;
  }

  getProviderInfo(): Record<string, any> {
    return {
      name: this.name,
      platform: 'Local / Self-Hosted Worker',
      type: 'local',
      alive: this.alive,
    };
  }

  getResources(): ResourceInfo {
    return {
      provider: this.name,
      display_name: 'Local PC / Fallback Worker',
      execution_model: 'local_worker',
      supports_arbitrary_notebooks: true,
      cpu_cores: 4,
      ram_gb: 8.0,
      gpu_name: null,
      gpu_count: 0,
      vram_gb: 0.0,
      available: this.alive,
      session_limit_hours: null,
      weekly_quota_hours: null,
      quota_used_hours: 0,
      policy_compliant: true,
      compliance_note:
        'Self-hosted fallback node with zero session timeout or external quota restrictions.',
      notes: 'Uncapped standby fallback · CPU/Local GPU execution',
    };
  }

  checkHealth(): boolean {
    return this.alive;
  }

  forceDisconnect() {
    this.alive = false;
  }

  revive() {
    this.alive = true;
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
