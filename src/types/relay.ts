export enum JobStatus {
  CREATED = 'CREATED',
  QUEUED = 'QUEUED',
  SCHEDULED = 'SCHEDULED',
  RUNNING = 'RUNNING',
  CHECKPOINTING = 'CHECKPOINTING',
  FAILURE_DETECTED = 'FAILURE_DETECTED',
  RECOVERY_PENDING = 'RECOVERY_PENDING',
  CHECKPOINT_VALIDATION = 'CHECKPOINT_VALIDATION',
  PROVIDER_SELECTION = 'PROVIDER_SELECTION',
  APPROVAL_REQUIRED = 'APPROVAL_REQUIRED',
  ENVIRONMENT_RESTORATION = 'ENVIRONMENT_RESTORATION',
  RESUMING = 'RESUMING',
  COMPLETED = 'COMPLETED',
  PAUSED = 'PAUSED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
  RECOVERY_FAILED = 'RECOVERY_FAILED',
  WAITING_FOR_PROVIDER = 'WAITING_FOR_PROVIDER',
  MANUAL_INTERVENTION_REQUIRED = 'MANUAL_INTERVENTION_REQUIRED',
}

export type WorkloadType =
  | 'llm_generation'
  | 'pytorch_training'
  | 'diffusion'
  | 'progressive';

export interface ResourceInfo {
  provider: string;
  display_name: string;
  cpu_cores: number;
  ram_gb: number;
  gpu_name: string | null;
  gpu_count: number;
  vram_gb: number;
  available: boolean;
  session_limit_hours: number | null;
  weekly_quota_hours: number | null;
  quota_used_hours: number;
  policy_compliant: boolean;
  compliance_note: string;
  notes: string;
}

export interface WorkerInfo {
  worker_id: string;
  provider: string;
  status: 'idle' | 'busy' | 'offline' | 'error';
  resources: ResourceInfo;
  last_heartbeat: string;
  metadata: Record<string, any>;
}

export interface CheckpointManifest {
  job_id: string;
  checkpoint_id: string;
  workload_type: string;
  status: 'pending' | 'verified' | 'corrupted';
  provider: string;
  global_step: number;
  framework: string;
  checkpoint_version: number;
  integrity: {
    algorithm: string;
    hash: string;
    verified: boolean;
  };
  created_at: string;
  metadata: Record<string, any>;
}

export interface JobHistoryEntry {
  event: string;
  at: string;
  status: JobStatus;
  [key: string]: any;
}

export interface Job {
  job_id: string;
  workload_type: WorkloadType | string;
  config: Record<string, any>;
  status: JobStatus;
  provider: string | null;
  worker_id: string | null;
  current_step: number;
  total_steps: number;
  checkpoint_id: string | null;
  idempotency_key?: string;
  vram_required_gb: number;
  auto_failover: boolean;
  failover_count: number;
  lost_uncheckpointed_steps: number;
  last_output_preview?: string;
  created_at: string;
  updated_at: string;
  metadata: Record<string, any>;
  history: JobHistoryEntry[];
}
