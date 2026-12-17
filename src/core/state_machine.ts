/**
 * Transactional job lifecycle state machine — Cloud Dynasty Free-Tier Relay.
 */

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

// Allowed transitions (from → set of valid next states)
export const TRANSITIONS: Record<JobStatus, Set<JobStatus>> = {
  [JobStatus.CREATED]: new Set([JobStatus.QUEUED, JobStatus.CANCELLED]),
  [JobStatus.QUEUED]: new Set([JobStatus.SCHEDULED, JobStatus.CANCELLED, JobStatus.PAUSED]),
  [JobStatus.SCHEDULED]: new Set([JobStatus.RUNNING, JobStatus.WAITING_FOR_PROVIDER, JobStatus.CANCELLED]),
  [JobStatus.RUNNING]: new Set([
    JobStatus.CHECKPOINTING,
    JobStatus.FAILURE_DETECTED,
    JobStatus.COMPLETED,
    JobStatus.CANCELLED,
    JobStatus.PAUSED,
  ]),
  [JobStatus.CHECKPOINTING]: new Set([
    JobStatus.RUNNING,
    JobStatus.FAILURE_DETECTED,
    JobStatus.COMPLETED,
  ]),
  [JobStatus.FAILURE_DETECTED]: new Set([
    JobStatus.RECOVERY_PENDING,
    JobStatus.FAILED,
    JobStatus.MANUAL_INTERVENTION_REQUIRED,
  ]),
  [JobStatus.RECOVERY_PENDING]: new Set([
    JobStatus.CHECKPOINT_VALIDATION,
    JobStatus.RECOVERY_FAILED,
    JobStatus.PAUSED,
  ]),
  [JobStatus.CHECKPOINT_VALIDATION]: new Set([
    JobStatus.PROVIDER_SELECTION,
    JobStatus.RECOVERY_FAILED,
    JobStatus.MANUAL_INTERVENTION_REQUIRED,
  ]),
  [JobStatus.PROVIDER_SELECTION]: new Set([
    JobStatus.APPROVAL_REQUIRED,
    JobStatus.ENVIRONMENT_RESTORATION,
    JobStatus.WAITING_FOR_PROVIDER,
    JobStatus.RECOVERY_FAILED,
  ]),
  [JobStatus.APPROVAL_REQUIRED]: new Set([
    JobStatus.ENVIRONMENT_RESTORATION,
    JobStatus.PAUSED,
    JobStatus.CANCELLED,
  ]),
  [JobStatus.ENVIRONMENT_RESTORATION]: new Set([
    JobStatus.RESUMING,
    JobStatus.RECOVERY_FAILED,
  ]),
  [JobStatus.RESUMING]: new Set([
    JobStatus.RUNNING,
    JobStatus.RECOVERY_FAILED,
    JobStatus.COMPLETED,
  ]),
  [JobStatus.COMPLETED]: new Set(),
  [JobStatus.PAUSED]: new Set([JobStatus.QUEUED, JobStatus.RECOVERY_PENDING, JobStatus.CANCELLED]),
  [JobStatus.FAILED]: new Set(),
  [JobStatus.CANCELLED]: new Set(),
  [JobStatus.RECOVERY_FAILED]: new Set([
    JobStatus.RECOVERY_PENDING,
    JobStatus.MANUAL_INTERVENTION_REQUIRED,
    JobStatus.FAILED,
  ]),
  [JobStatus.WAITING_FOR_PROVIDER]: new Set([
    JobStatus.SCHEDULED,
    JobStatus.PROVIDER_SELECTION,
    JobStatus.PAUSED,
    JobStatus.CANCELLED,
  ]),
  [JobStatus.MANUAL_INTERVENTION_REQUIRED]: new Set([
    JobStatus.RECOVERY_PENDING,
    JobStatus.CANCELLED,
    JobStatus.FAILED,
  ]),
};

export class JobStateMachine {
  status: JobStatus;

  constructor(initial: JobStatus = JobStatus.CREATED) {
    this.status = initial;
  }

  canTransition(newStatus: JobStatus): boolean {
    const valid = TRANSITIONS[this.status];
    return valid ? valid.has(newStatus) : false;
  }

  transition(newStatus: JobStatus): JobStatus {
    if (!this.canTransition(newStatus)) {
      throw new Error(`Illegal transition: ${this.status} → ${newStatus}`);
    }
    this.status = newStatus;
    return this.status;
  }
}
