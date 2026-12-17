import { RelayOrchestrator } from '../core/orchestrator';
import { JobManager } from '../core/job_manager';
import { JobStatus, JobStateMachine } from '../core/state_machine';
import { DuplicateJobError, ProviderError, StaleWorkerError } from '../core/exceptions';
import {
  LocalProvider,
  SimulatedColabProvider,
  SimulatedHuggingFaceSpacesProvider,
  SimulatedKaggleProvider,
  SimulatedLightningProvider,
} from '../providers/adapters';
import { CheckpointValidator } from '../checkpoint/validator';

export interface TestResult {
  id: string;
  name: string;
  category: string;
  status: 'passed' | 'failed';
  durationMs: number;
  error?: string;
  details?: string;
}

function runTest(
  id: string,
  name: string,
  category: string,
  fn: () => string
): TestResult {
  const start = performance.now();
  try {
    const details = fn();
    return {
      id,
      name,
      category,
      status: 'passed',
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      details,
    };
  } catch (e: any) {
    return {
      id,
      name,
      category,
      status: 'failed',
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      error: e?.message || String(e),
    };
  }
}

export async function runAllTests(): Promise<TestResult[]> {
  const results: TestResult[] = [];

  // T01 — Colab disconnect
  results.push(
    runTest('T01', 'Colab Disconnect Recovery', 'Failover', () => {
      const colab = new SimulatedColabProvider();
      const kaggle = new SimulatedKaggleProvider();
      const orch = new RelayOrchestrator([colab, kaggle], false);
      let job = orch.submit({ workload_type: 'llm_generation', total_steps: 30, checkpoint_every: 5, preferred_provider: 'colab' });
      job = orch.runUntil(job.job_id, { simulate_failure_at: 17 });
      if (job.status !== JobStatus.FAILURE_DETECTED) throw new Error(`Expected FAILURE_DETECTED, got ${job.status}`);
      job = orch.recover(job.job_id, 'kaggle');
      if (job.status !== JobStatus.RUNNING || job.provider !== 'kaggle' || job.current_step !== 15) {
        throw new Error(`Expected Kaggle resume at step 15, got ${job.provider} @ ${job.current_step}`);
      }
      job = orch.runUntil(job.job_id);
      if (job.status !== JobStatus.COMPLETED || job.current_step !== 30) throw new Error('Did not finish at step 30');
      return 'Colab dropped at step 17; resumed from verified step 15 onto Kaggle and completed 30/30.';
    })
  );

  // T02 — Kaggle session termination
  results.push(
    runTest('T02', 'Kaggle Session Termination', 'Failover', () => {
      const kaggle = new SimulatedKaggleProvider();
      const lightning = new SimulatedLightningProvider();
      const orch = new RelayOrchestrator([kaggle, lightning], false);
      let job = orch.submit({ workload_type: 'pytorch_training', total_steps: 20, checkpoint_every: 5, preferred_provider: 'kaggle' });
      job = orch.runUntil(job.job_id, { simulate_failure_at: 12 });
      job = orch.recover(job.job_id, 'lightning');
      if (job.provider !== 'lightning' || job.current_step !== 10) {
        throw new Error(`Expected Lightning resume at step 10, got ${job.provider} @ ${job.current_step}`);
      }
      return 'Kaggle terminated at step 12; recovered cleanly onto Lightning Studio at step 10.';
    })
  );

  // T03 — Worker network loss
  results.push(
    runTest('T03', 'Worker Network Loss Detection', 'Health Monitor', () => {
      const colab = new SimulatedColabProvider();
      const local = new LocalProvider();
      const orch = new RelayOrchestrator([colab, local], false);
      let job = orch.submit({ total_steps: 20, checkpoint_every: 5, preferred_provider: 'colab' });
      job = orch.runUntil(job.job_id, { max_steps: 6 });
      colab.forceDisconnect(); // network drops
      job = orch.stepOnce(job.job_id);
      if (job.status !== JobStatus.FAILURE_DETECTED || colab.checkHealth()) {
        throw new Error('Failed to mark worker unavailable on network drop');
      }
      return 'Heartbeat detected dropped worker; transitioned job to FAILURE_DETECTED.';
    })
  );

  // T04 — Checkpoint corruption
  results.push(
    runTest('T04', 'Checkpoint Corruption Rejection', 'State Integrity', () => {
      const colab = new SimulatedColabProvider();
      const kaggle = new SimulatedKaggleProvider();
      const orch = new RelayOrchestrator([colab, kaggle], false);
      let job = orch.submit({ total_steps: 20, checkpoint_every: 5, preferred_provider: 'colab' });
      job = orch.runUntil(job.job_id, { simulate_failure_at: 12 });
      const ckpts = orch.checkpoints.listCheckpoints(job.job_id);
      orch.checkpoints.corruptCheckpoint(job.job_id, ckpts[1].checkpoint_id); // corrupt step 10
      job = orch.recover(job.job_id, 'kaggle');
      if (job.current_step !== 5) throw new Error(`Expected fallback to step 5, got ${job.current_step}`);
      return 'Corrupted step-10 checkpoint rejected by SHA-256; safely restored verified step 5.';
    })
  );

  // T05 — Storage interruption / uncommitted RAM loss boundary
  results.push(
    runTest('T05', 'Last Committed State Preserved', 'External State', () => {
      const colab = new SimulatedColabProvider();
      const kaggle = new SimulatedKaggleProvider();
      const orch = new RelayOrchestrator([colab, kaggle], false);
      let job = orch.submit({ total_steps: 20, checkpoint_every: 5, preferred_provider: 'colab' });
      for (let i = 0; i < 12; i++) job = orch.stepOnce(job.job_id);
      job = orch.stepOnce(job.job_id, 13);
      job = orch.recover(job.job_id, 'kaggle');
      if (job.current_step !== 10 || job.lost_uncheckpointed_steps !== 2) {
        throw new Error(`Expected rollback to step 10 with 2 lost RAM steps, got ${job.current_step}`);
      }
      return 'Discarded uncommitted RAM steps 11-12 on crash; restored exact step-10 snapshot.';
    })
  );

  // T06 — GPU unavailable -> alternative searched
  results.push(
    runTest('T06', 'GPU Unavailable Alternative Search', 'Scheduler', () => {
      const colab = new SimulatedColabProvider();
      colab.forceDisconnect();
      const kaggle = new SimulatedKaggleProvider();
      const orch = new RelayOrchestrator([colab, kaggle], false);
      const job = orch.submit({ workload_type: 'image_generation', total_steps: 10, vram_required_gb: 12 });
      if (job.provider !== 'kaggle') throw new Error(`Expected kaggle fallback, got ${job.provider}`);
      return 'Colab offline; intelligent scheduler routed 12GB VRAM job to Kaggle Dual T4.';
    })
  );

  // T07 — Insufficient VRAM -> worker rejected
  results.push(
    runTest('T07', 'Insufficient VRAM Rejection', 'Resource Guard', () => {
      const local = new LocalProvider(); // 0 GB VRAM
      const orch = new RelayOrchestrator([local], false);
      let rejected = false;
      try {
        orch.submit({ workload_type: 'diffusion', total_steps: 10, vram_required_gb: 16, strict_vram: true });
      } catch (e) {
        if (e instanceof ProviderError) rejected = true;
      }
      if (!rejected) throw new Error('Under-provisioned 0GB VRAM local worker was not rejected');
      return 'Strict VRAM guard rejected 0GB Local CPU node for 16GB VRAM job.';
    })
  );

  // T08 — Duplicate job delivery
  results.push(
    runTest('T08', 'Duplicate Job Idempotency Guard', 'Idempotency', () => {
      const local = new LocalProvider();
      const orch = new RelayOrchestrator([local], false);
      orch.submit({ total_steps: 10, idempotency_key: 'idem-tx-900' });
      let blocked = false;
      try {
        orch.submit({ total_steps: 10, idempotency_key: 'idem-tx-900' });
      } catch (e) {
        if (e instanceof DuplicateJobError) blocked = true;
      }
      if (!blocked) throw new Error('Duplicate idempotency key was not blocked');
      return 'Second delivery with duplicate idempotency_key blocked with DuplicateJobError.';
    })
  );

  // T09 — Controller restart -> Jobs restored from persistent database
  results.push(
    runTest('T09', 'Controller Restart State Restore', 'Persistence', () => {
      const key = 'dynasty_test_restart_jobs';
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.removeItem(key);
      }
      // Boot controller 1
      const jm1 = new JobManager(true, key);
      const created = jm1.createJob('python_script', { checkpoint_every: 5 }, { total_steps: 20 });
      jm1.transition(created.job_id, JobStatus.QUEUED);
      jm1.transition(created.job_id, JobStatus.SCHEDULED);
      jm1.transition(created.job_id, JobStatus.RUNNING);
      // Boot controller 2 reading same persistent store
      const jm2 = new JobManager(true, key);
      const restored = jm2.get(created.job_id);
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.removeItem(key);
      }
      if (restored.status !== JobStatus.RUNNING || restored.job_id !== created.job_id) {
        throw new Error('Controller restart failed to restore job from storage');
      }
      return `Controller restart cleanly reloaded ${restored.job_id} in RUNNING state.`;
    })
  );

  // T10 — Manual approval denied -> Job safely paused
  results.push(
    runTest('T10', 'Manual Approval Denied -> Paused', 'Hybrid Approval', () => {
      const colab = new SimulatedColabProvider();
      const kaggle = new SimulatedKaggleProvider();
      const orch = new RelayOrchestrator([colab, kaggle], false);
      let job = orch.submit({
        total_steps: 20,
        checkpoint_every: 5,
        preferred_provider: 'colab',
        switching_mode: 'manual_approval',
      });
      job = orch.runUntil(job.job_id, { simulate_failure_at: 7 });
      job = orch.recover(job.job_id, 'kaggle');
      if (job.status !== JobStatus.APPROVAL_REQUIRED) {
        throw new Error(`Expected APPROVAL_REQUIRED, got ${job.status}`);
      }
      job = orch.denyRecovery(job.job_id);
      if (job.status !== JobStatus.PAUSED) {
        throw new Error(`Expected PAUSED after denial, got ${job.status}`);
      }
      return 'Manual recovery denial safely moved job to PAUSED with state intact.';
    })
  );

  // T11 — Provider quota exhausted -> excluded from scheduling
  results.push(
    runTest('T11', 'Quota Exhausted Provider Exclusion', 'Policy & Quotas', () => {
      const kaggle = new SimulatedKaggleProvider();
      kaggle.exhaustQuota();
      const lightning = new SimulatedLightningProvider();
      const orch = new RelayOrchestrator([kaggle, lightning], false);
      const job = orch.submit({ total_steps: 10, preferred_provider: 'kaggle' });
      if (job.provider !== 'lightning') {
        throw new Error(`Expected quota-exhausted Kaggle to be skipped for Lightning, got ${job.provider}`);
      }
      return 'Quota-exhausted Kaggle excluded; job scheduled on Lightning Studio.';
    })
  );

  // T12 — Environment / Execution model compatibility (HF Spaces app hosting guard)
  results.push(
    runTest('T12', 'HF Spaces Hosting Compatibility Guard', 'Compatibility', () => {
      const hf = new SimulatedHuggingFaceSpacesProvider();
      const local = new LocalProvider();
      const orch = new RelayOrchestrator([hf, local], false);
      const job = orch.submit({
        workload_type: 'pytorch_training',
        total_steps: 10,
        preferred_provider: 'huggingface',
      });
      if (job.provider !== 'local') {
        throw new Error(`Expected HF Spaces app-host to be skipped for training, got ${job.provider}`);
      }
      return 'HF Spaces treated strictly as app-hosting; PyTorch training routed to compatible worker.';
    })
  );

  // T13 — Two workers claim one job -> stale worker fenced off
  results.push(
    runTest('T13', 'Fencing Token Stale Worker Guard', 'Concurrency', () => {
      const colab = new SimulatedColabProvider();
      const kaggle = new SimulatedKaggleProvider();
      const orch = new RelayOrchestrator([colab, kaggle], false);
      let job = orch.submit({ total_steps: 20, checkpoint_every: 5, preferred_provider: 'colab' });
      const oldWorkerId = job.worker_id!;
      const oldToken = job.fencing_token;

      job = orch.runUntil(job.job_id, { simulate_failure_at: 7 });
      job = orch.recover(job.job_id, 'kaggle');

      let fenced = false;
      try {
        orch.runUntil(job.job_id, { max_steps: 1, worker_id: oldWorkerId, fencing_token: oldToken });
      } catch (e) {
        if (e instanceof StaleWorkerError) fenced = true;
      }
      if (!fenced) throw new Error('Stale worker was not fenced off after failover');
      return `Old Colab worker (token ${oldToken}) fenced off after Kaggle acquired token ${job.fencing_token}.`;
    })
  );

  // T14 — Recovery interrupted again -> multi-hop chain recovery
  results.push(
    runTest('T14', 'Multi-Hop Chained Recovery', 'Resilience', () => {
      const colab = new SimulatedColabProvider();
      const kaggle = new SimulatedKaggleProvider();
      const local = new LocalProvider();
      const orch = new RelayOrchestrator([colab, kaggle, local], false);

      let job = orch.submit({ workload_type: 'video_generation', total_steps: 30, checkpoint_every: 5, preferred_provider: 'colab' });
      job = orch.runUntil(job.job_id, { simulate_failure_at: 7 }); // checkpoint 5
      job = orch.recover(job.job_id, 'kaggle');
      job = orch.runUntil(job.job_id, { simulate_failure_at: 17 }); // checkpoint 15
      job = orch.recover(job.job_id, 'local');
      job = orch.runUntil(job.job_id);
      if (job.status !== JobStatus.COMPLETED || job.failover_count !== 2) {
        throw new Error(`Expected 2-hop completion, status=${job.status}, failovers=${job.failover_count}`);
      }
      return '2-hop failover (Colab -> Kaggle -> Local) completed 30/30 steps cleanly.';
    })
  );

  // T15 — State machine & SHA-256 validator invariants
  results.push(
    runTest('T15', 'State Machine & Output SHA-256', 'Validation', () => {
      const validator = new CheckpointValidator();
      const payload = JSON.stringify({ step: 30, rng: 98123 });
      const digest = validator.hashString(payload);
      validator.verify(payload, digest);

      const sm = new JobStateMachine(JobStatus.CREATED);
      sm.transition(JobStatus.QUEUED);
      sm.transition(JobStatus.SCHEDULED);
      sm.transition(JobStatus.RUNNING);
      let illegalBlocked = false;
      try {
        sm.transition(JobStatus.CREATED);
      } catch {
        illegalBlocked = true;
      }
      if (!illegalBlocked) throw new Error('Illegal backwards transition permitted');
      return 'SHA-256 output validation and transactional state machine rules verified.';
    })
  );

  return results;
}
