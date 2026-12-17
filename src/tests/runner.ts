import { RelayOrchestrator } from '../core/orchestrator';
import { JobStatus, JobStateMachine } from '../core/state_machine';
import { LocalProvider, SimulatedColabProvider, SimulatedKaggleProvider } from '../providers/adapters';
import { CheckpointManager } from '../checkpoint/manager';
import { CheckpointValidator } from '../checkpoint/validator';

export interface TestResult {
  name: string;
  category: string;
  status: 'passed' | 'failed';
  durationMs: number;
  error?: string;
  details?: string;
}

export async function runAllTests(): Promise<TestResult[]> {
  const results: TestResult[] = [];

  // 1. test_interrupt_and_recover
  {
    const start = performance.now();
    try {
      const colab = new SimulatedColabProvider();
      const kaggle = new SimulatedKaggleProvider();
      const local = new LocalProvider();
      const orch = new RelayOrchestrator([colab, kaggle, local]);

      let job = orch.submit({ total_steps: 40, checkpoint_every: 5, preferred_provider: 'colab' });
      if (job.status !== JobStatus.RUNNING || job.provider !== 'colab') {
        throw new Error(`Expected RUNNING on colab, got ${job.status} on ${job.provider}`);
      }

      job = orch.runUntil(job.job_id, { simulate_failure_at: 15 });
      if (job.status !== JobStatus.FAILURE_DETECTED || job.current_step !== 14) {
        throw new Error(`Expected FAILURE_DETECTED at step 14, got ${job.status} at step ${job.current_step}`);
      }

      const latest = orch.checkpoints.getLatest(job.job_id);
      if (!latest || latest.global_step !== 10) {
        throw new Error(`Expected latest checkpoint at step 10, got ${latest?.global_step}`);
      }

      job = orch.recover(job.job_id, 'kaggle');
      if (job.status !== JobStatus.RUNNING || job.provider !== 'kaggle' || job.current_step !== 10) {
        throw new Error(`Expected Kaggle resume at step 10, got ${job.provider} at ${job.current_step}`);
      }

      job = orch.runUntil(job.job_id);
      if (job.status !== JobStatus.COMPLETED || job.current_step !== 40) {
        throw new Error(`Expected COMPLETED at step 40, got ${job.status} at ${job.current_step}`);
      }

      results.push({
        name: 'test_interrupt_and_recover',
        category: 'Recovery',
        status: 'passed',
        durationMs: Math.round(performance.now() - start),
        details: 'Simulated Colab disconnect at step 15, verified step 10 checkpoint, resumed on Kaggle to step 40 with zero loss.',
      });
    } catch (e: any) {
      results.push({
        name: 'test_interrupt_and_recover',
        category: 'Recovery',
        status: 'failed',
        durationMs: Math.round(performance.now() - start),
        error: e.message,
      });
    }
  }

  // 2. test_full_local_run
  {
    const start = performance.now();
    try {
      const local = new LocalProvider();
      const orch = new RelayOrchestrator([local]);
      let job = orch.submit({ total_steps: 20, checkpoint_every: 5, preferred_provider: 'local' });
      job = orch.runUntil(job.job_id);
      if (job.status !== JobStatus.COMPLETED || job.current_step !== 20) {
        throw new Error(`Expected job to complete 20 steps, got ${job.current_step}`);
      }
      const latest = orch.checkpoints.getLatest(job.job_id);
      if (!latest || latest.global_step !== 20) {
        throw new Error(`Expected final checkpoint at step 20`);
      }

      results.push({
        name: 'test_full_local_run',
        category: 'Local Worker',
        status: 'passed',
        durationMs: Math.round(performance.now() - start),
        details: 'Local agent executed uninterrupted 20-step workload with 4 atomic checkpoints to completion.',
      });
    } catch (e: any) {
      results.push({
        name: 'test_full_local_run',
        category: 'Local Worker',
        status: 'failed',
        durationMs: Math.round(performance.now() - start),
        error: e.message,
      });
    }
  }

  // 3. test_checkpoint_integrity_sha256
  {
    const start = performance.now();
    try {
      const validator = new CheckpointValidator();
      const payload = JSON.stringify({ current_step: 10, seed: 42, weights: [0.1, 0.4, 0.9] });
      const hash = validator.hashString(payload);
      if (hash.length !== 64) {
        throw new Error(`Invalid SHA-256 digest length: ${hash.length}`);
      }
      validator.verify(payload, hash);

      let caught = false;
      try {
        validator.verify(payload + 'tampered', hash);
      } catch {
        caught = true;
      }
      if (!caught) {
        throw new Error('Integrity validator failed to reject tampered payload');
      }

      results.push({
        name: 'test_checkpoint_integrity_sha256',
        category: 'Checkpoint Integrity',
        status: 'passed',
        durationMs: Math.round(performance.now() - start),
        details: 'Verified cryptographic SHA-256 integrity calculation and tamper rejection.',
      });
    } catch (e: any) {
      results.push({
        name: 'test_checkpoint_integrity_sha256',
        category: 'Checkpoint Integrity',
        status: 'failed',
        durationMs: Math.round(performance.now() - start),
        error: e.message,
      });
    }
  }

  // 4. test_state_machine_legal_and_illegal_transitions
  {
    const start = performance.now();
    try {
      const sm = new JobStateMachine(JobStatus.CREATED);
      sm.transition(JobStatus.QUEUED);
      sm.transition(JobStatus.SCHEDULED);
      sm.transition(JobStatus.RUNNING);
      sm.transition(JobStatus.CHECKPOINTING);
      sm.transition(JobStatus.RUNNING);

      let caught = false;
      try {
        sm.transition(JobStatus.CREATED); // Illegal backwards transition
      } catch {
        caught = true;
      }
      if (!caught) {
        throw new Error('State machine allowed illegal backwards transition');
      }

      results.push({
        name: 'test_state_machine_transitions',
        category: 'State Machine',
        status: 'passed',
        durationMs: Math.round(performance.now() - start),
        details: 'Enforced formal state transition rules and prohibited illegal rollback.',
      });
    } catch (e: any) {
      results.push({
        name: 'test_state_machine_transitions',
        category: 'State Machine',
        status: 'failed',
        durationMs: Math.round(performance.now() - start),
        error: e.message,
      });
    }
  }

  return results;
}
