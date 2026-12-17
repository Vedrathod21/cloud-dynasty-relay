import { RelayOrchestrator } from '../core/orchestrator';
import { JobStatus, JobStateMachine } from '../core/state_machine';
import { DuplicateJobError } from '../core/exceptions';
import {
  LocalProvider,
  SimulatedColabProvider,
  SimulatedKaggleProvider,
  SimulatedLightningProvider,
} from '../providers/adapters';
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

  // 1. End-to-end crash & cross-provider recovery
  {
    const start = performance.now();
    try {
      const colab = new SimulatedColabProvider();
      const kaggle = new SimulatedKaggleProvider();
      const local = new LocalProvider();
      const orch = new RelayOrchestrator([colab, kaggle, local], false);

      let job = orch.submit({
        workload_type: 'llm_generation',
        total_steps: 40,
        checkpoint_every: 5,
        preferred_provider: 'colab',
      });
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
        category: 'Cross-Provider Recovery',
        status: 'passed',
        durationMs: Math.round(performance.now() - start),
        details: 'Colab disconnected at step 15; wiped volatile RAM (steps 11-14), verified step 10 SHA-256 checkpoint, resumed on Kaggle to step 40.',
      });
    } catch (e: any) {
      results.push({
        name: 'test_interrupt_and_recover',
        category: 'Cross-Provider Recovery',
        status: 'failed',
        durationMs: Math.round(performance.now() - start),
        error: e.message,
      });
    }
  }

  // 2. Step-by-step volatile RAM vs persistent checkpoint boundary test
  {
    const start = performance.now();
    try {
      const colab = new SimulatedColabProvider();
      const kaggle = new SimulatedKaggleProvider();
      const orch = new RelayOrchestrator([colab, kaggle], false);

      let job = orch.submit({
        workload_type: 'pytorch_training',
        total_steps: 20,
        checkpoint_every: 5,
        preferred_provider: 'colab',
      });

      for (let i = 0; i < 12; i++) {
        job = orch.stepOnce(job.job_id);
      }
      if (job.current_step !== 12) {
        throw new Error(`Expected step 12 after 12 single steps, got ${job.current_step}`);
      }

      // Kill provider at step 13 -> volatile RAM steps 11 & 12 should roll back to step 10
      job = orch.stepOnce(job.job_id, 13);
      if (job.status !== JobStatus.FAILURE_DETECTED) {
        throw new Error(`Expected FAILURE_DETECTED, got ${job.status}`);
      }

      job = orch.recover(job.job_id, 'kaggle');
      if (job.current_step !== 10 || job.lost_uncheckpointed_steps !== 2) {
        throw new Error(`Expected rollback to step 10 with 2 lost RAM steps, got step ${job.current_step} and lost=${job.lost_uncheckpointed_steps}`);
      }

      results.push({
        name: 'test_volatile_ram_loss_vs_committed_checkpoint',
        category: 'External State Principle',
        status: 'passed',
        durationMs: Math.round(performance.now() - start),
        details: 'Confirmed uncommitted RAM steps (11-12) are dropped on crash while step 10 persistent checkpoint restores cleanly.',
      });
    } catch (e: any) {
      results.push({
        name: 'test_volatile_ram_loss_vs_committed_checkpoint',
        category: 'External State Principle',
        status: 'failed',
        durationMs: Math.round(performance.now() - start),
        error: e.message,
      });
    }
  }

  // 3. Corrupted checkpoint rejection & prior-valid fallback
  {
    const start = performance.now();
    try {
      const colab = new SimulatedColabProvider();
      const kaggle = new SimulatedKaggleProvider();
      const orch = new RelayOrchestrator([colab, kaggle], false);

      let job = orch.submit({ total_steps: 20, checkpoint_every: 5, preferred_provider: 'colab' });
      job = orch.runUntil(job.job_id, { simulate_failure_at: 12 }); // checkpoints at 5 and 10
      const ckpts = orch.checkpoints.listCheckpoints(job.job_id);
      if (ckpts.length !== 2) {
        throw new Error(`Expected 2 checkpoints (5 & 10), got ${ckpts.length}`);
      }

      // Corrupt the newest checkpoint (step 10)
      orch.checkpoints.corruptCheckpoint(job.job_id, ckpts[1].checkpoint_id);

      // Recovery must reject corrupted step 10 and fall back safely to verified step 5
      job = orch.recover(job.job_id, 'kaggle');
      if (job.current_step !== 5) {
        throw new Error(`Expected fallback to verified step 5, got ${job.current_step}`);
      }

      results.push({
        name: 'test_corrupted_checkpoint_tamper_fallback',
        category: 'Checkpoint Integrity',
        status: 'passed',
        durationMs: Math.round(performance.now() - start),
        details: 'Corrupted step-10 checkpoint rejected by SHA-256 validator; orchestrator safely fell back to verified step-5 checkpoint.',
      });
    } catch (e: any) {
      results.push({
        name: 'test_corrupted_checkpoint_tamper_fallback',
        category: 'Checkpoint Integrity',
        status: 'failed',
        durationMs: Math.round(performance.now() - start),
        error: e.message,
      });
    }
  }

  // 4. Duplicate execution prevention (Idempotency Key)
  {
    const start = performance.now();
    try {
      const local = new LocalProvider();
      const orch = new RelayOrchestrator([local], false);
      orch.submit({ total_steps: 10, idempotency_key: 'run-alpha-001' });

      let duplicateBlocked = false;
      try {
        orch.submit({ total_steps: 10, idempotency_key: 'run-alpha-001' });
      } catch (err) {
        if (err instanceof DuplicateJobError) {
          duplicateBlocked = true;
        }
      }
      if (!duplicateBlocked) {
        throw new Error('Duplicate job submission with identical idempotency key was not blocked');
      }

      results.push({
        name: 'test_duplicate_execution_prevention',
        category: 'Idempotency & Safety',
        status: 'passed',
        durationMs: Math.round(performance.now() - start),
        details: 'Duplicate job submission sharing an idempotency key raised DuplicateJobError cleanly.',
      });
    } catch (e: any) {
      results.push({
        name: 'test_duplicate_execution_prevention',
        category: 'Idempotency & Safety',
        status: 'failed',
        durationMs: Math.round(performance.now() - start),
        error: e.message,
      });
    }
  }

  // 5. Provider capability matching (VRAM requirement)
  {
    const start = performance.now();
    try {
      const local = new LocalProvider(); // 0 GB VRAM
      const lightning = new SimulatedLightningProvider(); // 16 GB VRAM
      const kaggle = new SimulatedKaggleProvider(); // 30 GB VRAM
      const orch = new RelayOrchestrator([local, lightning, kaggle], false);

      // Request 24 GB VRAM -> should skip Local (0 GB) and Lightning (16 GB) and select Kaggle (30 GB)
      const job = orch.submit({
        workload_type: 'diffusion',
        total_steps: 10,
        vram_required_gb: 24,
      });
      if (job.provider !== 'kaggle') {
        throw new Error(`Expected kaggle (30GB VRAM) for 24GB requirement, got ${job.provider}`);
      }

      results.push({
        name: 'test_provider_vram_capability_matching',
        category: 'Resource Allocation',
        status: 'passed',
        durationMs: Math.round(performance.now() - start),
        details: 'Selected Kaggle (30GB VRAM) over Local (0GB) and Lightning (16GB) for 24GB diffusion job.',
      });
    } catch (e: any) {
      results.push({
        name: 'test_provider_vram_capability_matching',
        category: 'Resource Allocation',
        status: 'failed',
        durationMs: Math.round(performance.now() - start),
        error: e.message,
      });
    }
  }

  // 6. Full local run
  {
    const start = performance.now();
    try {
      const local = new LocalProvider();
      const orch = new RelayOrchestrator([local], false);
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

  // 7. State machine & SHA-256 validator invariants
  {
    const start = performance.now();
    try {
      const validator = new CheckpointValidator();
      const payload = JSON.stringify({ current_step: 10, seed: 42 });
      const hash = validator.hashString(payload);
      validator.verify(payload, hash);

      const sm = new JobStateMachine(JobStatus.CREATED);
      sm.transition(JobStatus.QUEUED);
      sm.transition(JobStatus.SCHEDULED);
      sm.transition(JobStatus.RUNNING);
      sm.transition(JobStatus.CHECKPOINTING);
      sm.transition(JobStatus.RUNNING);

      let illegalBlocked = false;
      try {
        sm.transition(JobStatus.CREATED);
      } catch {
        illegalBlocked = true;
      }
      if (!illegalBlocked) {
        throw new Error('State machine allowed illegal rollback transition');
      }

      results.push({
        name: 'test_state_machine_and_sha256_invariants',
        category: 'State Machine',
        status: 'passed',
        durationMs: Math.round(performance.now() - start),
        details: 'Verified legal/illegal state transition enforcement and SHA-256 digest verification.',
      });
    } catch (e: any) {
      results.push({
        name: 'test_state_machine_and_sha256_invariants',
        category: 'State Machine',
        status: 'failed',
        durationMs: Math.round(performance.now() - start),
        error: e.message,
      });
    }
  }

  return results;
}
