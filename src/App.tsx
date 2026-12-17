import React, { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Hash,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  ChevronRight,
  XCircle,
  Copy,
  Check,
  Skull,
  Lock,
  Sparkles,
  BookOpen,
  PauseCircle,
  Gauge,
} from 'lucide-react';
import { BlueprintAuditLab } from './components/BlueprintAuditLab';
import {
  CelestialProgressBar,
  CloudDynastyEmblem,
  DynastyFooter,
  LightRealmManifesto,
} from './components/CloudDynastyBrand';

import { RelayOrchestrator } from './core/orchestrator';
import { Job, JobStatus, CheckpointManifest, WorkloadType, SwitchingMode } from './types/relay';
import {
  LocalProvider,
  SimulatedColabProvider,
  SimulatedHuggingFaceSpacesProvider,
  SimulatedKaggleProvider,
  SimulatedLightningProvider,
} from './providers/adapters';
import { runAllTests, TestResult } from './tests/runner';

// Global orchestrator & provider fleet
const colabProvider = new SimulatedColabProvider();
const kaggleProvider = new SimulatedKaggleProvider();
const lightningProvider = new SimulatedLightningProvider();
const huggingfaceProvider = new SimulatedHuggingFaceSpacesProvider();
const localProvider = new LocalProvider();

const orchestrator = new RelayOrchestrator([
  colabProvider,
  kaggleProvider,
  lightningProvider,
  huggingfaceProvider,
  localProvider,
]);

const WORKFLOW_STEPS = [
  { id: 1, label: 'Request' },
  { id: 2, label: 'Register' },
  { id: 3, label: 'Select' },
  { id: 4, label: 'Execute' },
  { id: 5, label: 'Checkpoint' },
  { id: 6, label: 'Fail Detect' },
  { id: 7, label: 'Retrieve' },
  { id: 8, label: 'Reselect' },
  { id: 9, label: 'Reconstruct' },
  { id: 10, label: 'Resume' },
  { id: 11, label: 'Validate' },
  { id: 12, label: 'Deliver' },
];

function getPipelineStage(status: JobStatus | undefined, failoverCount = 0): number {
  if (!status) return 0;
  switch (status) {
    case JobStatus.CREATED:
      return 1;
    case JobStatus.QUEUED:
      return 2;
    case JobStatus.SCHEDULED:
    case JobStatus.WAITING_FOR_PROVIDER:
      return 3;
    case JobStatus.RUNNING:
      return failoverCount > 0 ? 10 : 4;
    case JobStatus.CHECKPOINTING:
      return 5;
    case JobStatus.FAILURE_DETECTED:
      return 6;
    case JobStatus.RECOVERY_PENDING:
    case JobStatus.CHECKPOINT_VALIDATION:
      return 7;
    case JobStatus.PROVIDER_SELECTION:
    case JobStatus.APPROVAL_REQUIRED:
      return 8;
    case JobStatus.ENVIRONMENT_RESTORATION:
      return 9;
    case JobStatus.RESUMING:
      return 10;
    case JobStatus.COMPLETED:
      return 12;
    default:
      return 6;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'relay' | 'jobs' | 'checkpoints' | 'providers' | 'blueprint' | 'tests'>('relay');
  const [currentJob, setCurrentJob] = useState<Job | null>(null);
  const [allJobs, setAllJobs] = useState<Job[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [checkpoints, setCheckpoints] = useState<CheckpointManifest[]>([]);
  const [testResults, setTestResults] = useState<TestResult[]>([]);
  const [runningTests, setRunningTests] = useState(false);
  const [providerTick, setProviderTick] = useState(0);
  const [logs, setLogs] = useState<Array<{ time: string; text: string; type?: 'info' | 'warn' | 'success' | 'error' }>>([]);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  // Custom Job form
  const [formWorkload, setFormWorkload] = useState<WorkloadType>('llm_generation');
  const [formSteps, setFormSteps] = useState(30);
  const [formCkptEvery, setFormCkptEvery] = useState(5);
  const [formProvider, setFormProvider] = useState<'colab' | 'kaggle' | 'lightning' | 'huggingface' | 'local'>('colab');
  const [formVram, setFormVram] = useState(8);
  const [formStrictVram, setFormStrictVram] = useState(true);
  const [formIdempotency, setFormIdempotency] = useState('');
  const [formSwitchingMode, setFormSwitchingMode] = useState<SwitchingMode>('hybrid_auto');
  const [formError, setFormError] = useState<string | null>(null);

  const [inspectedCkpt, setInspectedCkpt] = useState<{ manifest: CheckpointManifest; state: any } | null>(null);

  const logsContainerRef = useRef<HTMLDivElement>(null);
  const abortRunRef = useRef(false);

  const addLog = (text: string, type: 'info' | 'warn' | 'success' | 'error' = 'info') => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [...prev.slice(-120), { time, text, type }]);
  };

  useEffect(() => {
    if (logsContainerRef.current) {
      logsContainerRef.current.scrollTop = logsContainerRef.current.scrollHeight;
    }
  }, [logs]);

  useEffect(() => {
    const restoredJobs = orchestrator.jobs.listJobs();
    setAllJobs(restoredJobs);
    if (restoredJobs.length > 0) {
      setCurrentJob({ ...restoredJobs[0] });
      setCheckpoints(orchestrator.checkpoints.listCheckpoints(restoredJobs[0].job_id));
      addLog(`Restored ${restoredJobs.length} job record(s) from persistent state store.`, 'info');
    } else {
      addLog('Cloud Dynasty Universal Free-Tier Relay v1.0 initialized.', 'info');
    }
    runTestSuite();
  }, []);

  const syncState = (jobId?: string) => {
    const jobsList = orchestrator.jobs.listJobs();
    setAllJobs(jobsList);
    const targetId = jobId || currentJob?.job_id;
    if (targetId) {
      try {
        const j = orchestrator.jobs.get(targetId);
        setCurrentJob({ ...j });
        setCheckpoints(orchestrator.checkpoints.listCheckpoints(targetId));
      } catch {
        setCheckpoints(orchestrator.checkpoints.listAllCheckpoints());
      }
    } else {
      setCheckpoints(orchestrator.checkpoints.listAllCheckpoints());
    }
    setProviderTick((t) => t + 1);
  };

  // Demo: Colab -> Disconnect at 17 -> Verified step 15 -> Kaggle Resume -> Step 30
  const handleStartDemo = async () => {
    if (isRunning) return;
    abortRunRef.current = false;
    setIsRunning(true);
    setLogs([]);
    addLog('Starting Cloud Dynasty Relay v1.0 demo (Colab -> Failure at 17 -> Kaggle Failover)...', 'info');

    colabProvider.revive();
    kaggleProvider.revive();
    lightningProvider.revive();
    huggingfaceProvider.revive();
    localProvider.revive();

    const job = orchestrator.submit({
      workload_type: 'llm_generation',
      total_steps: 30,
      checkpoint_every: 5,
      preferred_provider: 'colab',
      vram_required_gb: 8,
      switching_mode: 'hybrid_auto',
    });
    syncState(job.job_id);
    addLog(`[Step 1-4] Registered ${job.job_id} on Google Colab (Lease Token #${job.fencing_token}).`, 'info');
    await new Promise((r) => setTimeout(r, 420));

    let active = job;
    for (let s = 1; s <= 17; s++) {
      if (abortRunRef.current) break;
      if (s === 17) {
        active = orchestrator.stepOnce(active.job_id, 17);
        syncState(active.job_id);
        addLog(`Step 17: Colab runtime disconnected! Volatile RAM wiped (step 16 lost).`, 'error');
        const latest = orchestrator.checkpoints.getLatest(active.job_id);
        addLog(
          `[Step 6-7] Retrieved verified checkpoint: Step ${latest?.global_step} (${latest?.checkpoint_id}, ${latest?.size_bytes}B) SHA-256 ${latest?.integrity.hash.substring(0, 16)}...`,
          'warn'
        );
        break;
      } else {
        active = orchestrator.stepOnce(active.job_id);
        syncState(active.job_id);
        if (s % 5 === 0) {
          addLog(`[Step 5] Atomic checkpoint verified at step ${s} (SHA-256 OK).`, 'success');
        }
        await new Promise((r) => setTimeout(r, 100));
      }
    }

    await new Promise((r) => setTimeout(r, 700));

    addLog('[Step 8-9] Reselecting Kaggle Dual T4 & reconstructing environment...', 'info');
    active = orchestrator.recover(active.job_id, 'kaggle');
    syncState(active.job_id);
    addLog(
      `[Step 10] Resumed on KAGGLE (Token #${active.fencing_token}) at step ${active.current_step} (Recovery: ${active.recovery_time_ms}ms, discarded ${active.lost_uncheckpointed_steps} uncommitted RAM step).`,
      'success'
    );
    await new Promise((r) => setTimeout(r, 650));

    while (!abortRunRef.current && active.status !== JobStatus.COMPLETED) {
      const prevStep = active.current_step;
      active = orchestrator.stepOnce(active.job_id);
      syncState(active.job_id);
      if (active.current_step !== prevStep && active.current_step % 5 === 0) {
        addLog(`[Step 5] Checkpoint committed at step ${active.current_step} on ${active.provider?.toUpperCase()}.`, 'success');
      }
      if (active.status === JobStatus.FAILURE_DETECTED) {
        active = orchestrator.recover(active.job_id);
        syncState(active.job_id);
      }
      await new Promise((r) => setTimeout(r, 90));
    }

    if (active.status === JobStatus.COMPLETED) {
      addLog(`[Step 11-12] Output validated & delivered! ${active.current_step}/${active.total_steps} steps completed.`, 'success');
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#c8a96b', '#e6cb8f', '#315d91', '#6550a0'],
      });
    }
    setIsRunning(false);
  };

  const handleAutoRunJob = async () => {
    if (!currentJob || isRunning) return;
    if (currentJob.status === JobStatus.COMPLETED || currentJob.status === JobStatus.PAUSED) return;
    abortRunRef.current = false;
    setIsRunning(true);

    let active = orchestrator.jobs.get(currentJob.job_id);

    if (active.status === JobStatus.FAILURE_DETECTED) {
      try {
        active = orchestrator.recover(active.job_id);
        syncState(active.job_id);
        if (active.status === JobStatus.APPROVAL_REQUIRED) {
          addLog(`Manual approval required before failover to ${active.pending_approval?.target_provider}.`, 'warn');
          setIsRunning(false);
          return;
        }
        addLog(`Recovered ${active.job_id} onto ${active.provider?.toUpperCase()} at step ${active.current_step}.`, 'success');
      } catch (e: any) {
        addLog(`Recovery failed: ${e.message}`, 'error');
        setIsRunning(false);
        return;
      }
    }

    while (!abortRunRef.current && active.status !== JobStatus.COMPLETED) {
      const prevStep = active.current_step;
      active = orchestrator.stepOnce(active.job_id);
      syncState(active.job_id);

      if (active.status === JobStatus.FAILURE_DETECTED) {
        addLog(`Disconnect detected on ${active.provider}! Volatile RAM wiped.`, 'error');
        if (active.auto_failover) {
          await new Promise((r) => setTimeout(r, 450));
          try {
            active = orchestrator.recover(active.job_id);
            syncState(active.job_id);
            if (active.status === JobStatus.APPROVAL_REQUIRED) {
              addLog(`Hybrid Approval Gate triggered: ${active.pending_approval?.reason}`, 'warn');
              break;
            }
            addLog(`Auto-failover -> resumed on ${active.provider?.toUpperCase()} (Token #${active.fencing_token}) at step ${active.current_step}.`, 'success');
          } catch (err: any) {
            addLog(`Failover halted: ${err.message}`, 'error');
            break;
          }
        } else {
          addLog('Manual approval policy active: awaiting operator recovery decision.', 'warn');
          break;
        }
      } else if (active.current_step !== prevStep && active.current_step % (active.config.checkpoint_every || 5) === 0) {
        addLog(`Verified SHA-256 checkpoint committed at step ${active.current_step}.`, 'success');
      }

      await new Promise((r) => setTimeout(r, 130));
    }

    if (active.status === JobStatus.COMPLETED) {
      addLog(`Job ${active.job_id} completed (${active.current_step}/${active.total_steps}).`, 'success');
    }
    setIsRunning(false);
  };

  const handleStepSingle = () => {
    if (!currentJob || currentJob.status === JobStatus.COMPLETED) return;
    try {
      const updated = orchestrator.stepOnce(currentJob.job_id);
      syncState(updated.job_id);
      if (updated.status === JobStatus.FAILURE_DETECTED) {
        addLog(`Worker unhealthy! Job ${updated.job_id} entered FAILURE_DETECTED.`, 'error');
      } else {
        addLog(`Executed step ${updated.current_step}/${updated.total_steps} on ${updated.provider}.`, 'info');
      }
    } catch (e: any) {
      addLog(`Error executing step: ${e.message}`, 'error');
    }
  };

  const handleKillActiveProvider = () => {
    if (!currentJob || !currentJob.provider) return;
    const p = orchestrator.providers.get(currentJob.provider) as any;
    if (p && typeof p.forceDisconnect === 'function') {
      p.forceDisconnect();
      setProviderTick((t) => t + 1);
      addLog(`Injected mid-job disconnect on ${currentJob.provider.toUpperCase()}!`, 'warn');
    }
  };

  const handleRecoverNow = (providerChoice?: string) => {
    if (!currentJob) return;
    try {
      addLog(`Initiating recovery for ${currentJob.job_id}${providerChoice ? ` onto ${providerChoice}` : ''}...`, 'info');
      const recovered = orchestrator.recover(currentJob.job_id, providerChoice);
      syncState(recovered.job_id);
      if (recovered.status === JobStatus.APPROVAL_REQUIRED) {
        addLog(`Approval required: ${recovered.pending_approval?.reason}`, 'warn');
      } else {
        addLog(
          `Recovered on ${recovered.provider?.toUpperCase()} (Token #${recovered.fencing_token}) at step ${recovered.current_step}.`,
          'success'
        );
      }
    } catch (e: any) {
      syncState(currentJob.job_id);
      addLog(`Recovery failed: ${e.message}`, 'error');
    }
  };

  const handleApproveRecovery = () => {
    if (!currentJob) return;
    try {
      const approved = orchestrator.approveRecovery(currentJob.job_id);
      syncState(approved.job_id);
      addLog(`Approved failover to ${approved.provider?.toUpperCase()} — resumed at step ${approved.current_step}.`, 'success');
    } catch (e: any) {
      addLog(`Approval error: ${e.message}`, 'error');
    }
  };

  const handleDenyRecovery = () => {
    if (!currentJob) return;
    try {
      const paused = orchestrator.denyRecovery(currentJob.job_id);
      syncState(paused.job_id);
      addLog(`Recovery denied by operator — ${paused.job_id} safely PAUSED with verified state intact.`, 'warn');
    } catch (e: any) {
      addLog(`Denial error: ${e.message}`, 'error');
    }
  };

  const handleCreateCustomJob = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      const job = orchestrator.submit({
        workload_type: formWorkload,
        total_steps: Number(formSteps),
        checkpoint_every: Number(formCkptEvery),
        preferred_provider: formProvider,
        vram_required_gb: Number(formVram),
        strict_vram: formStrictVram,
        idempotency_key: formIdempotency.trim() || undefined,
        auto_failover: formSwitchingMode === 'hybrid_auto',
        switching_mode: formSwitchingMode,
      });
      syncState(job.job_id);
      setActiveTab('relay');
      addLog(
        `Submitted ${job.job_id} (${formWorkload}, ${job.total_steps} steps, ${formSwitchingMode}) -> ${job.provider?.toUpperCase()}.`,
        'success'
      );
    } catch (err: any) {
      setFormError(err.message);
      addLog(`Job submission rejected: ${err.message}`, 'error');
    }
  };

  const handleCorruptCheckpoint = (ckpt: CheckpointManifest) => {
    try {
      orchestrator.checkpoints.corruptCheckpoint(ckpt.job_id, ckpt.checkpoint_id);
      syncState(ckpt.job_id);
      addLog(`Fault injected: ${ckpt.checkpoint_id} corrupted! SHA-256 validator will reject it.`, 'warn');
    } catch (e: any) {
      addLog(`Corruption failed: ${e.message}`, 'error');
    }
  };

  const runTestSuite = async () => {
    setRunningTests(true);
    try {
      const results = await runAllTests();
      setTestResults(results);
      const passedCount = results.filter((r) => r.status === 'passed').length;
      addLog(
        `QA Verification Suite (T01-T15): ${passedCount}/${results.length} passed.`,
        passedCount === results.length ? 'success' : 'error'
      );
    } catch (e: any) {
      addLog(`Test suite error: ${e.message}`, 'error');
    } finally {
      setRunningTests(false);
    }
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedHash(text);
      setTimeout(() => setCopiedHash(null), 2000);
    } catch {
      addLog('Clipboard access blocked by browser permissions.', 'warn');
    }
  };

  const inspectCheckpointDetails = (ckpt: CheckpointManifest) => {
    try {
      const state = orchestrator.checkpoints.loadState(ckpt.job_id, ckpt.checkpoint_id);
      setInspectedCkpt({ manifest: ckpt, state });
    } catch (err: any) {
      addLog(`SHA-256 Integrity Rejection on ${ckpt.checkpoint_id}: ${err.message}`, 'error');
      setInspectedCkpt({
        manifest: ckpt,
        state: {
          INTEGRITY_ERROR: err.message,
          ACTION: 'Payload blocked from loading; orchestrator falls back to prior verified checkpoint.',
        },
      });
    }
  };

  const getStatusBadge = (status: JobStatus) => {
    switch (status) {
      case JobStatus.COMPLETED:
        return (
          <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" /> Completed
          </span>
        );
      case JobStatus.RUNNING:
        return (
          <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-[#315D91]/30 text-[#D9E0E8] border border-[#315D91]/60 inline-flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-[#C8A96B]" /> Running
          </span>
        );
      case JobStatus.APPROVAL_REQUIRED:
        return (
          <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" /> Approval Required
          </span>
        );
      case JobStatus.PAUSED:
        return (
          <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-[#101827] text-[#D9E0E8] border border-[#252F3D] inline-flex items-center gap-1.5">
            <PauseCircle className="w-3.5 h-3.5" /> Paused
          </span>
        );
      case JobStatus.FAILURE_DETECTED:
      case JobStatus.RECOVERY_FAILED:
        return (
          <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" /> {status}
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-[#6550A0]/25 text-[#D9E0E8] border border-[#6550A0]/50 inline-flex items-center gap-1.5">
            <RotateCcw className="w-3.5 h-3.5" /> {status}
          </span>
        );
    }
  };

  const activeStage = getPipelineStage(currentJob?.status, currentJob?.failover_count);
  const allProviderList = Array.from(orchestrator.providers.values());
  const passedTests = testResults.filter((t) => t.status === 'passed').length;

  // Section 16 aggregate metrics
  const completedCount = allJobs.filter((j) => j.status === JobStatus.COMPLETED).length;
  const terminalJobs = allJobs.filter(
    (j) => j.status === JobStatus.COMPLETED || j.status === JobStatus.RECOVERY_FAILED
  ).length;
  const jobSuccessRate = terminalJobs > 0 ? Math.round((completedCount / terminalJobs) * 100) : 100;
  const totalFailovers = allJobs.reduce((acc, j) => acc + j.failover_count, 0);
  const failedRecoveries = allJobs.filter((j) => j.status === JobStatus.RECOVERY_FAILED).length;
  const recoveryAttempts = totalFailovers + failedRecoveries;
  const recoverySuccessRate =
    recoveryAttempts > 0 ? Math.round((totalFailovers / recoveryAttempts) * 100) : 100;
  const avgRecoveryMs =
    totalFailovers > 0
      ? Math.round(allJobs.reduce((acc, j) => acc + j.recovery_time_ms, 0) / Math.max(1, allJobs.filter((j) => j.recovery_time_ms > 0).length))
      : 0;
  const allVaultCheckpoints = orchestrator.checkpoints.listAllCheckpoints();
  const vaultTotalBytes = allVaultCheckpoints.reduce((acc, c) => acc + c.size_bytes, 0);
  const tamperedCount = allVaultCheckpoints.filter((c) => c.status === 'corrupted').length;
  const healthyNodes = allProviderList.filter((p) => p.checkHealth()).length;
  const selectedFormAdapter = orchestrator.providers.get(formProvider);
  const selectedFormResources = selectedFormAdapter?.getResources();

  return (
    <div className="min-h-screen bg-[#030509] text-[#F4F3EF] celestial-bg flex flex-col" data-provider-tick={providerTick}>
      {/* Transparent Midnight Glass Header */}
      <header className="border-b border-[#252F3D] bg-[#080F1D]/85 backdrop-blur-md sticky top-0 z-40">
        <CelestialProgressBar />
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-8 py-3">
            {/* Zone 1: Custom Silver-White Wordmark + Original Emblem */}
            <button
              type="button"
              onClick={() => setActiveTab('relay')}
              className="flex items-center gap-3 whitespace-nowrap shrink-0 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#C8A96B] rounded-lg"
            >
              <CloudDynastyEmblem size={32} />
              <span className="font-dynasty text-xl font-semibold tracking-[0.14em] text-[#F4F3EF]">
                CLOUD DYNASTY
              </span>
            </button>

            {/* Zone 2: Minimal Editorial Menu (Space Grotesk + Thin Platinum/Gold Underline) */}
            <nav className="hidden lg:flex items-center gap-6 overflow-x-auto">
              {[
                { id: 'relay', label: 'Live Relay' },
                { id: 'jobs', label: `Jobs (${allJobs.length})` },
                { id: 'checkpoints', label: `Checkpoints (${checkpoints.length})` },
                { id: 'providers', label: 'Fleet & Policy' },
                { id: 'blueprint', label: 'Blueprint & Audit' },
                { id: 'tests', label: `QA (${passedTests}/${testResults.length})` },
              ].map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      if (tab.id === 'checkpoints') {
                        setCheckpoints(
                          currentJob
                            ? orchestrator.checkpoints.listCheckpoints(currentJob.job_id)
                            : orchestrator.checkpoints.listAllCheckpoints()
                        );
                      }
                      setActiveTab(tab.id as any);
                    }}
                    className={`font-cd-nav py-1.5 text-xs font-medium tracking-wide transition-colors border-b-2 whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'text-[#F4F3EF] border-[#C8A96B]'
                        : 'text-[#929CAB] border-transparent hover:text-[#D9E0E8] hover:border-[#AAB7C8]/50'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Single Primary Action */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                disabled={isRunning}
                onClick={handleStartDemo}
                className="cd-btn-metallic px-4 py-2 rounded-[10px] bg-[#101827] text-[#F4F3EF] font-cd-nav text-xs font-semibold tracking-wide inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5 text-[#C8A96B] fill-current" />
                {isRunning ? 'Running Relay' : 'Run Failover Demo'}
              </button>
            </div>
          </div>

          {/* Mobile / Tablet Editorial Nav Row */}
          <nav className="flex lg:hidden items-center gap-4 pb-2.5 overflow-x-auto">
            {[
              { id: 'relay', label: 'Live Relay' },
              { id: 'jobs', label: `Jobs (${allJobs.length})` },
              { id: 'checkpoints', label: `Checkpoints (${checkpoints.length})` },
              { id: 'providers', label: 'Fleet & Policy' },
              { id: 'blueprint', label: 'Blueprint & Audit' },
              { id: 'tests', label: `QA (${passedTests}/${testResults.length})` },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    if (tab.id === 'checkpoints') {
                      setCheckpoints(
                        currentJob
                          ? orchestrator.checkpoints.listCheckpoints(currentJob.job_id)
                          : orchestrator.checkpoints.listAllCheckpoints()
                      );
                    }
                    setActiveTab(tab.id as any);
                  }}
                  className={`font-cd-nav py-1 text-xs font-medium border-b-2 whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-[#F4F3EF] border-[#C8A96B]'
                      : 'text-[#929CAB] border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Editorial Hero / Pillar 01 Strip */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#252F3D]/80 pb-4">
          <div>
            <div className="text-[11px] font-mono tracking-[0.18em] text-[#AAB7C8]">
              Universal Free-Tier Compute Relay · Beyond Boundaries, Beyond Time
            </div>
            <h1 className="font-dynasty text-2xl sm:text-3xl font-semibold text-[#F4F3EF] mt-1">
              Minimum-Loss Orchestration &amp; Cross-Provider Recovery
            </h1>
          </div>
          <div className="text-xs font-mono text-[#929CAB] tabular-nums">
            {healthyNodes}/{allProviderList.length} Nodes Online · Checkpoint-First Sovereignty
          </div>
        </div>

        {/* TAB 1: LIVE RELAY CONSOLE */}
        {activeTab === 'relay' && (
          <div className="space-y-6">
            {/* Top KPI Cards (Midnight Glass Surfaces) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="cd-glass p-4 flex flex-col justify-between dynasty-glow-gold">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] tracking-wider text-[#AAB7C8] font-mono">Job Lifecycle</span>
                  <Activity className="w-4 h-4 text-[#C8A96B]" />
                </div>
                <div className="mt-2">
                  <div className="text-lg font-bold font-mono text-[#F4F3EF] truncate">
                    {currentJob ? currentJob.status : 'STANDBY'}
                  </div>
                  <div className="text-[11px] text-[#929CAB] mt-1 font-mono truncate">
                    {currentJob ? `${currentJob.job_id} · Lease #${currentJob.fencing_token}` : 'No active workload'}
                  </div>
                </div>
              </div>

              <div className="cd-glass p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] tracking-wider text-[#AAB7C8] font-mono">Active Worker</span>
                  <Server className="w-4 h-4 text-[#315D91]" />
                </div>
                <div className="mt-2">
                  <div className="text-lg font-bold font-mono text-[#F4F3EF] uppercase">
                    {currentJob?.provider || 'NONE'}
                  </div>
                  <div className="text-[11px] text-[#929CAB] mt-1 font-mono truncate">
                    {currentJob
                      ? `Failovers: ${currentJob.failover_count} · Mode: ${currentJob.switching_mode}`
                      : `${healthyNodes}/${allProviderList.length} Nodes Online`}
                  </div>
                </div>
              </div>

              <div className="cd-glass p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] tracking-wider text-[#AAB7C8] font-mono">Minimum-Loss Gauge</span>
                  <Gauge className="w-4 h-4 text-[#6550A0]" />
                </div>
                <div className="mt-2">
                  <div className="text-lg font-bold font-mono text-[#F4F3EF] tabular-nums">
                    {currentJob ? `${currentJob.current_step} / ${currentJob.total_steps}` : '0 / 0'}
                  </div>
                  <div className="text-[11px] text-[#929CAB] mt-1 font-mono tabular-nums">
                    {checkpoints.length} verified · {currentJob?.lost_uncheckpointed_steps ?? 0} RAM steps lost
                  </div>
                </div>
              </div>

              <div className="cd-glass p-4 flex flex-col justify-between border-[#C8A96B]/40">
                <div>
                  <span className="text-[11px] font-mono text-[#C8A96B] tracking-wider">Failover Simulation</span>
                  <p className="text-xs text-[#D9E0E8] mt-0.5">Colab Crash ➔ Verified Kaggle Hop</p>
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    disabled={isRunning}
                    onClick={handleStartDemo}
                    className={`flex-1 py-2 px-3 rounded-[10px] text-xs font-cd-nav font-semibold tracking-wide transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      isRunning
                        ? 'bg-[#101827] text-[#929CAB] cursor-not-allowed'
                        : 'bg-[#C8A96B] text-[#030509] hover:bg-[#e6cb8f]'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    {isRunning ? 'Running...' : 'Run Demo'}
                  </button>
                  {isRunning && (
                    <button
                      onClick={() => {
                        abortRunRef.current = true;
                        setIsRunning(false);
                        addLog('Simulation paused by operator.', 'warn');
                      }}
                      className="px-2.5 py-2 rounded-[10px] bg-rose-950/60 border border-rose-800/50 text-rose-300 text-xs font-semibold"
                    >
                      Stop
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Hybrid Manual Approval Gate Prompt (Section 9 & T10) */}
            {currentJob?.status === JobStatus.APPROVAL_REQUIRED && currentJob.pending_approval && (
              <div className="bg-amber-950/35 border border-amber-500/60 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 dynasty-glow-gold">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
                    <AlertTriangle className="w-4 h-4" />
                    Hybrid Switching Approval Required
                  </div>
                  <p className="text-xs text-slate-200 font-mono">
                    {currentJob.pending_approval.reason} · Target:{' '}
                    <span className="text-[#c8a96b] uppercase font-bold">
                      {currentJob.pending_approval.target_provider}
                    </span>{' '}
                    · Checkpoint Step {currentJob.pending_approval.restored_step}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleApproveRecovery}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                  >
                    Approve & Resume
                  </button>
                  <button
                    onClick={handleDenyRecovery}
                    className="px-3.5 py-2 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-700 text-rose-200 text-xs font-bold"
                  >
                    Deny & Pause Safely
                  </button>
                </div>
              </div>
            )}

            {/* 12-Step Relay Execution Pipeline */}
            <div className="cd-glass p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#AAB7C8]">
                  12-Step Fault-Tolerant Execution Pipeline
                </span>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-[#929CAB]">
                  <span>Jobs: <strong className="text-emerald-400">{completedCount}/{allJobs.length} ({jobSuccessRate}%)</strong></span>
                  <span>Failovers: <strong className="text-[#C8A96B]">{totalFailovers} ({recoverySuccessRate}% OK)</strong></span>
                  <span>Avg Recovery: <strong className="text-[#D9E0E8]">{avgRecoveryMs}ms</strong></span>
                  <span>Vault: <strong className="text-[#F4F3EF]">{(vaultTotalBytes / 1024).toFixed(1)} KB</strong></span>
                  <span>
                    Integrity:{' '}
                    <strong className={tamperedCount > 0 ? 'text-amber-300' : 'text-emerald-400'}>
                      {tamperedCount > 0 ? `${tamperedCount} Rejected` : '100% SHA-256'}
                    </strong>
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
                {WORKFLOW_STEPS.map((step) => {
                  const isCurrent = activeStage === step.id;
                  const isDone = activeStage > step.id;
                  const isFail = step.id === 6 && currentJob?.status === JobStatus.FAILURE_DETECTED;
                  return (
                    <div
                      key={step.id}
                      className={`rounded-lg px-2 py-1.5 border text-center transition-all ${
                        isFail
                          ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                          : isCurrent
                          ? 'border-[#C8A96B] bg-[#C8A96B]/20 text-[#C8A96B] font-bold'
                          : isDone
                          ? 'border-emerald-700/50 bg-emerald-950/30 text-emerald-300'
                          : 'border-[#252F3D] bg-[#101827]/60 text-[#929CAB]'
                      }`}
                    >
                      <div className="text-[9px] font-mono opacity-75">#{step.id}</div>
                      <div className="text-[10px] font-medium truncate">{step.label}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Provider Relay Topology & Controls */}
            <div className="cd-glass p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <Cpu className="w-4 h-4 text-[#C8A96B]" />
                  <h2 className="font-dynasty text-base font-semibold tracking-wide text-[#F4F3EF]">
                    Multi-Provider Relay Fleet (5 Adapters)
                  </h2>
                </div>
                <span className="text-[11px] font-mono text-[#929CAB]">
                  Checkpoint-Based Restoration · HF Spaces App-Host Compliant
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {allProviderList.map((adapter) => {
                  const res = adapter.getResources();
                  const isActiveNode = currentJob?.provider === adapter.name;
                  return (
                    <div
                      key={adapter.name}
                      className={`border rounded-[12px] p-3.5 transition-all ${
                        !res.available
                          ? 'border-rose-800/60 bg-rose-950/15'
                          : isActiveNode
                          ? 'border-[#C8A96B] bg-[#C8A96B]/10 dynasty-glow-gold'
                          : 'border-[#252F3D] bg-[#101827]/55'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-100">
                          {adapter.name}
                        </span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                            res.available
                              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/60'
                              : 'bg-rose-950 text-rose-300 border border-rose-800/60'
                          }`}
                        >
                          {res.available ? 'ONLINE' : 'DEAD'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-300 mt-2 space-y-0.5 font-mono">
                        <p className="truncate">{res.gpu_name || 'CPU Worker'}</p>
                        <p className="text-slate-400">
                          VRAM: {res.vram_gb}GB · RAM: {res.ram_gb}GB
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {res.execution_model === 'app_hosting' ? 'App Hosting Only' : 'Compute Worker'}
                        </p>
                      </div>
                      {isActiveNode && (
                        <div className="mt-2.5 pt-2 border-t border-[#C8A96B]/25 flex items-center justify-between text-[11px]">
                          <span className="text-[#C8A96B] font-semibold">Assigned</span>
                          <span className="font-mono text-[#D9E0E8] tabular-nums">Step {currentJob?.current_step}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Active Job Execution & Output Preview */}
              {currentJob && (
                <div className="pt-4 border-t border-slate-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-slate-400">Progress:</span>
                      <span className="text-white font-bold">
                        {currentJob.current_step} / {currentJob.total_steps} Steps
                      </span>
                      <span className="text-[#c8a96b]">
                        ({Math.round((currentJob.current_step / currentJob.total_steps) * 100)}%)
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                        {currentJob.switching_mode === 'hybrid_auto' ? 'Mode: Hybrid Auto' : 'Mode: Manual Approval'}
                      </span>
                    </div>
                    <div>{getStatusBadge(currentJob.status)}</div>
                  </div>

                  <div className="w-full h-3 bg-slate-950 rounded-full overflow-hidden p-0.5 border border-slate-800">
                    <div
                      className="h-full bg-gradient-to-r from-[#c8a96b] via-[#315d91] to-[#6550a0] rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, (currentJob.current_step / currentJob.total_steps) * 100)}%`,
                      }}
                    />
                  </div>

                  {/* Live Workload Continuity Output */}
                  <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3">
                    <div className="flex items-center justify-between text-[10px] font-mono uppercase text-slate-400 mb-1">
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="w-3 h-3 text-[#c8a96b]" />
                        Workload Continuity State ({currentJob.workload_type})
                      </span>
                      <span>
                        VRAM Req: {currentJob.vram_required_gb}GB · Fencing Token #{currentJob.fencing_token}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-emerald-300/95 leading-relaxed break-words">
                      {currentJob.last_output_preview}
                    </p>
                  </div>

                  {/* Operator Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        disabled={
                          isRunning ||
                          currentJob.status === JobStatus.COMPLETED ||
                          currentJob.status === JobStatus.PAUSED ||
                          currentJob.status === JobStatus.APPROVAL_REQUIRED
                        }
                        onClick={handleAutoRunJob}
                        className="px-3 py-1.5 rounded-lg bg-[#c8a96b] hover:bg-[#e6cb8f] text-[#030509] text-xs font-bold disabled:opacity-40 transition-all flex items-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        {currentJob.status === JobStatus.FAILURE_DETECTED ? 'Recover & Run' : 'Auto-Run Job'}
                      </button>

                      <button
                        disabled={
                          isRunning ||
                          currentJob.status === JobStatus.COMPLETED ||
                          currentJob.status === JobStatus.FAILURE_DETECTED ||
                          currentJob.status === JobStatus.PAUSED ||
                          currentJob.status === JobStatus.APPROVAL_REQUIRED
                        }
                        onClick={handleStepSingle}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 disabled:opacity-40 transition-all flex items-center gap-1"
                      >
                        <ChevronRight className="w-3.5 h-3.5" /> Step +1
                      </button>

                      {currentJob.status === JobStatus.RUNNING && (
                        <button
                          onClick={handleKillActiveProvider}
                          className="px-3 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 text-rose-200 text-xs font-semibold border border-rose-700/60 transition-all flex items-center gap-1.5"
                        >
                          <Skull className="w-3.5 h-3.5" /> Kill {currentJob.provider} Mid-Job
                        </button>
                      )}

                      {currentJob.status === JobStatus.FAILURE_DETECTED && (
                        <>
                          <button
                            onClick={() => handleRecoverNow('kaggle')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all flex items-center gap-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Recover ➔ Kaggle
                          </button>
                          <button
                            onClick={() => handleRecoverNow('lightning')}
                            className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold transition-all"
                          >
                            Recover ➔ Lightning
                          </button>
                          <button
                            onClick={() => handleRecoverNow('local')}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700"
                          >
                            Fallback ➔ Local
                          </button>
                        </>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-400 font-mono">
                      Checkpoint interval: every {currentJob.config.checkpoint_every || 5} steps
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Event Log + Verified Checkpoints */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="cd-glass p-4 flex flex-col h-[320px]">
                <div className="flex items-center justify-between border-b border-[#252F3D] pb-2 mb-2">
                  <div className="flex items-center space-x-2">
                    <Terminal className="w-4 h-4 text-[#C8A96B]" />
                    <span className="text-xs font-mono font-semibold tracking-wider text-[#D9E0E8]">
                      ORCHESTRATOR TELEMETRY LOG
                    </span>
                  </div>
                  <button
                    onClick={() => setLogs([])}
                    className="text-[10px] text-[#929CAB] hover:text-[#F4F3EF] font-mono"
                  >
                    Clear
                  </button>
                </div>

                <div ref={logsContainerRef} className="flex-1 overflow-y-auto space-y-1.5 pr-2 font-mono text-[11px]">
                  {logs.length === 0 ? (
                    <div className="text-[#929CAB] italic py-8 text-center">
                      No events yet. Click 'Run Demo' or dispatch a job.
                    </div>
                  ) : (
                    logs.map((log, idx) => (
                      <div
                        key={idx}
                        className={`leading-relaxed ${
                          log.type === 'error'
                            ? 'text-rose-400'
                            : log.type === 'warn'
                            ? 'text-amber-300'
                            : log.type === 'success'
                            ? 'text-emerald-400'
                            : 'text-[#D9E0E8]'
                        }`}
                      >
                        <span className="text-[#929CAB] mr-2">[{log.time}]</span>
                        {log.text}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="cd-glass p-4 flex flex-col h-[320px]">
                <div className="flex items-center justify-between border-b border-[#252F3D] pb-2 mb-2">
                  <div className="flex items-center space-x-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span className="text-xs font-mono font-semibold tracking-wider text-[#D9E0E8]">
                      VERIFIED CHECKPOINT VAULT
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-emerald-400">
                    SHA-256 Atomic Store
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                  {checkpoints.length === 0 ? (
                    <div className="text-slate-600 italic py-8 text-center text-xs">
                      No checkpoints created yet for active job.
                    </div>
                  ) : (
                    checkpoints
                      .slice()
                      .reverse()
                      .map((ckpt) => (
                        <div
                          key={ckpt.checkpoint_id}
                          className={`border rounded-lg p-2.5 transition-all flex items-center justify-between ${
                            ckpt.status === 'corrupted'
                              ? 'bg-rose-950/30 border-rose-700/60'
                              : 'bg-slate-900/60 border-slate-800 hover:border-[#c8a96b]/40'
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="flex items-center space-x-2">
                              <span className="font-mono text-xs font-bold text-slate-200">
                                Step {ckpt.global_step}
                              </span>
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 uppercase">
                                {ckpt.provider}
                              </span>
                              <span className="text-[10px] font-mono text-slate-500">
                                {ckpt.size_bytes}B
                              </span>
                              {ckpt.status === 'corrupted' ? (
                                <span className="text-[10px] text-rose-400 flex items-center gap-1 font-semibold">
                                  <ShieldAlert className="w-3 h-3" /> Corrupted
                                </span>
                              ) : (
                                <span className="text-[10px] text-emerald-400 flex items-center gap-1 font-semibold">
                                  <CheckCircle2 className="w-3 h-3" /> Verified
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 truncate mt-1 flex items-center gap-1">
                              <Hash className="w-3 h-3 text-[#c8a96b] shrink-0" />
                              <span className="truncate">{ckpt.integrity.hash}</span>
                            </div>
                          </div>

                          <div className="flex items-center space-x-1 shrink-0">
                            <button
                              onClick={() => copyToClipboard(ckpt.integrity.hash)}
                              title="Copy SHA-256"
                              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
                            >
                              {copiedHash === ckpt.integrity.hash ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              onClick={() => inspectCheckpointDetails(ckpt)}
                              className="px-2 py-1 rounded bg-[#c8a96b]/20 hover:bg-[#c8a96b]/30 text-[#c8a96b] text-[11px] font-semibold"
                            >
                              Inspect
                            </button>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: MULTI-JOB QUEUE & DISPATCHER */}
        {activeTab === 'jobs' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 cd-glass p-6">
              <div className="flex items-center space-x-3 pb-4 border-b border-[#252F3D] mb-5">
                <div className="w-9 h-9 rounded-lg bg-[#C8A96B]/20 text-[#C8A96B] flex items-center justify-center">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-dynasty text-lg font-semibold text-[#F4F3EF]">
                    Dispatch Universal Workload
                  </h2>
                  <p className="text-xs text-[#929CAB]">
                    7 workload adapters with hybrid switching &amp; idempotency keys.
                  </p>
                </div>
              </div>

              {formError && (
                <div className="mb-4 p-3 rounded-lg bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200 font-mono">
                  {formError}
                </div>
              )}

              <form onSubmit={handleCreateCustomJob} className="space-y-4">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5 font-mono">
                    Universal Workload Category
                  </label>
                  <select
                    value={formWorkload}
                    onChange={(e) => setFormWorkload(e.target.value as WorkloadType)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-[#c8a96b]"
                  >
                    <option value="llm_generation">LLM / Text Generation (Tokens + KV + RNG)</option>
                    <option value="image_generation">AI Image Generation (SDXL Latent + Seed)</option>
                    <option value="video_generation">AI Video Generation (Frame Chunk + AV Sync)</option>
                    <option value="pytorch_training">AI Model Training (Weights + AdamW + Epoch)</option>
                    <option value="finetuning">Model Fine-Tuning (LoRA Adapter + LR Sched)</option>
                    <option value="python_script">Python Script Execution (Task IDs + State)</option>
                    <option value="data_processing">Data Processing (Partition Manifests)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5 font-mono">
                      Total Steps
                    </label>
                    <input
                      type="number"
                      min="5"
                      max="500"
                      value={formSteps}
                      onChange={(e) => setFormSteps(Number(e.target.value))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-[#c8a96b]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5 font-mono">
                      Checkpoint Every
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={formSteps}
                      value={formCkptEvery}
                      onChange={(e) => setFormCkptEvery(Number(e.target.value))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-[#c8a96b]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5 font-mono">
                      Min VRAM (GB)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="30"
                      value={formVram}
                      onChange={(e) => setFormVram(Number(e.target.value))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-[#c8a96b]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5 font-mono">
                      Idempotency Key
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. run-alpha-01"
                      value={formIdempotency}
                      onChange={(e) => setFormIdempotency(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-[#c8a96b]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5 font-mono">
                    Preferred Initial Provider
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                    {(['colab', 'kaggle', 'lightning', 'huggingface', 'local'] as const).map((prov) => (
                      <button
                        type="button"
                        key={prov}
                        onClick={() => setFormProvider(prov)}
                        className={`p-2 rounded-lg border text-center text-[10px] font-semibold uppercase font-mono transition-all ${
                          formProvider === prov
                            ? 'border-[#c8a96b] bg-[#c8a96b]/20 text-[#c8a96b]'
                            : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:bg-slate-800'
                        }`}
                      >
                        {prov === 'huggingface' ? 'HF Space' : prov}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5 font-mono">
                    Failover Switching Policy
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormSwitchingMode('hybrid_auto')}
                      className={`p-2.5 rounded-lg border text-xs font-semibold transition-all ${
                        formSwitchingMode === 'hybrid_auto'
                          ? 'border-[#c8a96b] bg-[#c8a96b]/20 text-[#c8a96b]'
                          : 'border-slate-800 bg-slate-900/60 text-slate-400'
                      }`}
                    >
                      Hybrid Automatic
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormSwitchingMode('manual_approval')}
                      className={`p-2.5 rounded-lg border text-xs font-semibold transition-all ${
                        formSwitchingMode === 'manual_approval'
                          ? 'border-[#c8a96b] bg-[#c8a96b]/20 text-[#c8a96b]'
                          : 'border-slate-800 bg-slate-900/60 text-slate-400'
                      }`}
                    >
                      Manual Approval Gate
                    </button>
                  </div>
                </div>

                {/* Pre-Flight Free-Tier Terms & Hardware Guard Check */}
                {selectedFormResources && (
                  <div
                    className={`rounded-lg border p-3 text-[11px] space-y-1 ${
                      formProvider === 'huggingface' || formVram > selectedFormResources.vram_gb
                        ? 'bg-amber-950/30 border-amber-700/60 text-amber-200'
                        : 'bg-slate-900/70 border-slate-800 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono font-semibold">
                      <span>Pre-Flight Terms & Guard: {selectedFormResources.display_name}</span>
                      <span className="tabular-nums">
                        {selectedFormResources.vram_gb}GB VRAM · {selectedFormResources.execution_model}
                      </span>
                    </div>
                    <p className="text-slate-400 leading-relaxed">{selectedFormResources.compliance_note}</p>
                    {formProvider === 'huggingface' && (
                      <p className="text-amber-300 font-mono">
                        Policy Guard: HF Spaces is restricted to app_hosting; compute workloads auto-route to Colab/Kaggle/Lightning/Local.
                      </p>
                    )}
                    {formProvider !== 'huggingface' && formVram > selectedFormResources.vram_gb && (
                      <p className="text-amber-300 font-mono">
                        Capability Notice: Requested {formVram}GB VRAM exceeds {selectedFormResources.display_name} ({selectedFormResources.vram_gb}GB); scheduler will select a matching node or reject if strict.
                      </p>
                    )}
                    <label className="flex items-center gap-2 pt-1.5 text-slate-300 font-mono cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={formStrictVram}
                        onChange={(e) => setFormStrictVram(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-900 text-[#c8a96b] focus:ring-[#c8a96b]"
                      />
                      <span>Enforce Strict VRAM Guard (reject under-provisioned workers)</span>
                    </label>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-[#c8a96b] hover:bg-[#e6cb8f] text-[#030509] font-bold text-xs uppercase tracking-wider transition-all shadow-lg shadow-[#c8a96b]/20 flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" /> Dispatch Job to Central Controller
                </button>
              </form>
            </div>

            {/* Active & Historical Job Queue */}
            <div className="lg:col-span-7 cd-glass p-6 flex flex-col">
              <div className="flex items-center justify-between pb-4 border-b border-[#252F3D] mb-4">
                <div>
                  <h2 className="font-dynasty text-lg font-semibold text-[#F4F3EF]">
                    Persistent Job Registry
                  </h2>
                  <p className="text-xs text-[#929CAB]">
                    Survives controller restarts. Select any job to inspect or recover.
                  </p>
                </div>
                <button
                  onClick={() => {
                    orchestrator.jobs.clear();
                    orchestrator.checkpoints.clearAll();
                    setCurrentJob(null);
                    syncState();
                    addLog('Persistent job registry & checkpoint vault cleared.', 'info');
                  }}
                  className="px-2.5 py-1 rounded bg-rose-950/50 border border-rose-800/50 text-rose-300 text-[11px] font-semibold"
                >
                  Clear All
                </button>
              </div>

              {allJobs.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
                  <Layers className="w-10 h-10 text-slate-700 mb-2" />
                  <p className="text-sm text-slate-400">No jobs registered yet.</p>
                </div>
              ) : (
                <div className="space-y-2.5 overflow-y-auto max-h-[480px] pr-1">
                  {allJobs.map((j) => (
                    <div
                      key={j.job_id}
                      onClick={() => {
                        syncState(j.job_id);
                        setActiveTab('relay');
                      }}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all flex flex-wrap items-center justify-between gap-2 ${
                        currentJob?.job_id === j.job_id
                          ? 'border-[#c8a96b] bg-[#c8a96b]/10'
                          : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-white">{j.job_id}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            {j.workload_type}
                          </span>
                          {j.idempotency_key && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-950/60 text-purple-300 border border-purple-800/40">
                              key: {j.idempotency_key}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">
                          Node: <span className="text-slate-200 uppercase">{j.provider || '—'}</span> · Lease #{j.fencing_token} ·{' '}
                          <span className="text-slate-200">
                            {j.current_step}/{j.total_steps}
                          </span>{' '}
                          · Failovers: {j.failover_count}
                        </div>
                      </div>
                      <div>{getStatusBadge(j.status)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: CHECKPOINT VAULT & TAMPER TESTING */}
        {activeTab === 'checkpoints' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#252F3D]">
              <div>
                <h2 className="font-dynasty text-lg font-semibold text-[#F4F3EF]">
                  State Plane · External Checkpoint Vault
                </h2>
                <p className="text-xs text-[#929CAB]">
                  Atomic SHA-256 manifests with RNG, optimizer, latent, &amp; partition states. Inject tampering to test rejection.
                </p>
              </div>
              <button
                onClick={() => {
                  orchestrator.checkpoints.clearAll();
                  setCheckpoints([]);
                  addLog('External checkpoint vault cleared.', 'info');
                }}
                className="px-3 py-1.5 rounded-[10px] bg-rose-950/40 border border-rose-800/40 text-rose-300 font-cd-nav text-xs font-semibold hover:bg-rose-900/50"
              >
                Clear Vault
              </button>
            </div>

            {checkpoints.length === 0 ? (
              <div className="cd-glass p-12 text-center">
                <ShieldCheck className="w-10 h-10 text-[#929CAB] mx-auto mb-2" />
                <h3 className="text-sm font-semibold text-[#D9E0E8]">No checkpoints stored</h3>
                <p className="text-xs text-[#929CAB] mt-1 max-w-sm mx-auto">
                  Run the recovery demo or dispatch a workload to create atomic checkpoints.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {checkpoints.map((ckpt) => (
                  <div
                    key={ckpt.checkpoint_id}
                    className={`cd-glass p-4 space-y-3 transition-all ${
                      ckpt.status === 'corrupted'
                        ? 'border-rose-700/70'
                        : 'hover:border-[#C8A96B]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-[#c8a96b]">
                        {ckpt.checkpoint_id}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          ckpt.status === 'corrupted'
                            ? 'text-rose-300 bg-rose-950/50 border-rose-700/60'
                            : 'text-emerald-400 bg-emerald-950/40 border-emerald-800/40'
                        }`}
                      >
                        {ckpt.status}
                      </span>
                    </div>

                    <div className="text-xs space-y-1 text-slate-300">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Job / Step:</span>
                        <span className="font-mono font-bold text-white">
                          {ckpt.job_id} · Step {ckpt.global_step}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Provider / Size:</span>
                        <span className="font-mono uppercase">
                          {ckpt.provider} · {ckpt.size_bytes}B
                        </span>
                      </div>
                    </div>

                    <div className="bg-slate-950/80 rounded p-2 text-[10px] font-mono text-slate-400 break-all border border-slate-800">
                      <span className="text-[#c8a96b] block font-semibold mb-0.5">SHA-256 Digest:</span>
                      {ckpt.integrity.hash}
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => inspectCheckpointDetails(ckpt)}
                        className="flex-1 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-all"
                      >
                        Inspect Payload
                      </button>
                      {ckpt.status !== 'corrupted' && (
                        <button
                          onClick={() => handleCorruptCheckpoint(ckpt)}
                          className="px-2.5 py-1.5 rounded bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/50 text-rose-300 text-xs font-semibold"
                        >
                          Tamper
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: PROVIDER FLEET, POLICY COMPLIANCE & ARCHITECTURE PRINCIPLES */}
        {activeTab === 'providers' && (
          <div className="space-y-6">
            <div className="pb-3 border-b border-[#252F3D]">
              <h2 className="font-dynasty text-lg font-semibold text-[#F4F3EF]">
                Execution Plane · Provider Fleet, Quotas &amp; Policy Compliance
              </h2>
              <p className="text-xs text-[#929CAB]">
                Real hardware compatibility matrix, quota enforcement, and free-tier terms compliance guard.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {allProviderList.map((adapter) => {
                const res = adapter.getResources();
                const quotaPct = res.weekly_quota_hours
                  ? Math.round((res.quota_used_hours / res.weekly_quota_hours) * 100)
                  : 0;
                const isQuotaExhausted = Boolean((adapter as any).quotaExhausted);
                return (
                  <div
                    key={adapter.name}
                    className="cd-glass p-5 space-y-4 flex flex-col justify-between"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-sm text-slate-100">{res.display_name}</h3>
                          <p className="text-[11px] font-mono text-slate-400">{res.notes}</p>
                        </div>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-mono shrink-0 ${
                            res.available
                              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                              : 'bg-rose-950 text-rose-300 border border-rose-800'
                          }`}
                        >
                          {isQuotaExhausted ? 'QUOTA FULL' : res.available ? 'ONLINE' : 'DISCONNECTED'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-950/60 p-3 rounded-lg border border-slate-800/80 font-mono">
                        <div>
                          <span className="text-slate-500 block text-[10px]">Execution Model</span>
                          <span className="text-sky-300">{res.execution_model}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">VRAM / RAM / CPU</span>
                          <span className="text-slate-200">
                            {res.vram_gb}GB / {res.ram_gb}GB / {res.cpu_cores}c
                          </span>
                        </div>
                      </div>

                      {res.weekly_quota_hours && (
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] font-mono text-slate-400">
                            <span>Quota Used</span>
                            <span>
                              {res.quota_used_hours}h / {res.weekly_quota_hours}h ({quotaPct}%)
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${isQuotaExhausted ? 'bg-rose-500' : 'bg-[#315d91]'}`}
                              style={{ width: `${quotaPct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      <div className="flex items-start gap-2 text-[11px] bg-emerald-950/20 border border-emerald-900/40 rounded-lg p-2.5 text-emerald-200/90">
                        <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{res.compliance_note}</span>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          const a = adapter as any;
                          if (res.available) {
                            a.forceDisconnect();
                            addLog(`${res.display_name} disconnected.`, 'warn');
                          } else {
                            a.revive();
                            addLog(`${res.display_name} revived.`, 'success');
                          }
                          syncState();
                        }}
                        className={`flex-1 py-1.5 rounded text-xs font-semibold transition-all ${
                          res.available
                            ? 'bg-rose-950/60 border border-rose-800/60 text-rose-300 hover:bg-rose-900/70'
                            : 'bg-emerald-950/60 border border-emerald-800/60 text-emerald-300 hover:bg-emerald-900/70'
                        }`}
                      >
                        {res.available ? 'Disconnect' : 'Revive'}
                      </button>

                      {typeof (adapter as any).exhaustQuota === 'function' && (
                        <button
                          onClick={() => {
                            const a = adapter as any;
                            if (a.quotaExhausted) {
                              a.revive();
                              addLog(`${res.display_name} quota reset.`, 'success');
                            } else {
                              a.exhaustQuota();
                              addLog(`${res.display_name} quota exhausted — excluded from scheduler.`, 'warn');
                            }
                            syncState();
                          }}
                          className="px-2.5 py-1.5 rounded text-xs font-semibold bg-amber-950/60 border border-amber-800/50 text-amber-300 hover:bg-amber-900/60"
                        >
                          {isQuotaExhausted ? 'Reset Quota' : 'Exhaust Quota'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 5 Non-Negotiable Engineering Principles */}
            <div className="cd-glass border-[#C8A96B]/30 p-5 space-y-3">
              <div className="flex items-center space-x-2">
                <BookOpen className="w-4 h-4 text-[#C8A96B]" />
                <h3 className="font-dynasty text-base font-semibold text-[#C8A96B]">
                  Five Non-Negotiable Engineering Principles
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
                {[
                  {
                    title: '1. External State',
                    desc: 'Checkpoints live outside volatile Colab/Kaggle RAM in verified external storage.',
                  },
                  {
                    title: '2. Checkpoint First',
                    desc: 'Atomic SHA-256 checkpoints & latest pointers are committed before promotion.',
                  },
                  {
                    title: '3. Provider Independence',
                    desc: 'Central controller routes cleanly across Colab, Kaggle, Lightning, and Local.',
                  },
                  {
                    title: '4. Duplicate Protection',
                    desc: 'Idempotency keys and fencing tokens prevent stale workers and double outputs.',
                  },
                  {
                    title: '5. Policy Compliance',
                    desc: 'No CAPTCHA bypass or keep-alive evasion; respects free-tier quotas and roles.',
                  },
                ].map((p) => (
                  <div key={p.title} className="bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                    <div className="font-bold text-slate-100 mb-1">{p.title}</div>
                    <div className="text-[11px] text-slate-400 leading-relaxed">{p.desc}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: ARCHITECTURE BLUEPRINT, SCENARIO LAB & AUDIT */}
        {activeTab === 'blueprint' && (
          <BlueprintAuditLab
            jobs={allJobs}
            checkpoints={allVaultCheckpoints}
            testResults={testResults}
          />
        )}

        {/* TAB 6: T01-T15 VERIFICATION SUITE */}
        {activeTab === 'tests' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#252F3D]">
              <div>
                <h2 className="font-dynasty text-lg font-semibold text-[#F4F3EF]">
                  QA &amp; Safety Verification Suite — T01 to T15 ({passedTests}/{testResults.length} Passing)
                </h2>
                <p className="text-xs text-[#929CAB]">
                  Validates Colab/Kaggle crashes, checkpoint corruption, RAM loss boundaries, idempotency, fencing tokens, hybrid approval, and quotas.
                </p>
              </div>
              <button
                disabled={runningTests}
                onClick={runTestSuite}
                className="px-4 py-2 rounded-[10px] bg-[#C8A96B] hover:bg-[#e6cb8f] text-[#030509] font-cd-nav font-semibold text-xs tracking-wide transition-all flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${runningTests ? 'animate-spin' : ''}`} />
                {runningTests ? 'Running...' : 'Re-run T01-T15'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {testResults.map((t) => (
                <div
                  key={t.id}
                  className="cd-glass p-4 flex items-start justify-between hover:border-[#C8A96B]/40 transition-all"
                >
                  <div className="space-y-1 pr-2">
                    <div className="flex items-center flex-wrap gap-2">
                      {t.status === 'passed' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      )}
                      <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[#c8a96b]/20 text-[#c8a96b] font-bold">
                        {t.id}
                      </span>
                      <span className="font-mono text-xs font-bold text-white">{t.name}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 uppercase">
                        {t.category}
                      </span>
                    </div>
                    {t.details && <p className="text-xs text-slate-400 pl-6">{t.details}</p>}
                    {t.error && (
                      <p className="text-xs text-rose-400 pl-6 font-mono font-semibold">
                        Error: {t.error}
                      </p>
                    )}
                  </div>
                  <span className="text-xs font-mono text-slate-500 shrink-0">{t.durationMs}ms</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {/* The Light Realm · Section 07 Contrast Band */}
        <LightRealmManifesto onExploreVision={() => setActiveTab('blueprint')} />
      </main>

      {/* Checkpoint Payload Inspector Modal */}
      {inspectedCkpt && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="cd-glass border-[#C8A96B]/40 max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden dynasty-glow-gold">
            <div className="p-4 border-b border-[#252F3D] flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <ShieldCheck className="w-5 h-5 text-[#C8A96B]" />
                <h3 className="font-mono font-bold text-sm text-[#F4F3EF]">
                  Checkpoint Inspector: {inspectedCkpt.manifest.checkpoint_id}
                </h3>
              </div>
              <button
                onClick={() => setInspectedCkpt(null)}
                className="text-[#929CAB] hover:text-[#F4F3EF] p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs font-mono">
              <div className="bg-[#030509] p-3 rounded-[10px] border border-[#252F3D] space-y-1 text-[#D9E0E8]">
                <p>
                  <span className="text-[#929CAB]">Job ID:</span> {inspectedCkpt.manifest.job_id}
                </p>
                <p>
                  <span className="text-[#929CAB]">Global Step:</span> {inspectedCkpt.manifest.global_step}
                </p>
                <p>
                  <span className="text-[#929CAB]">Provider / Framework / Size:</span>{' '}
                  {inspectedCkpt.manifest.provider} / {inspectedCkpt.manifest.framework} / {inspectedCkpt.manifest.size_bytes}B
                </p>
                {inspectedCkpt.manifest.metadata?.environment && (
                  <p>
                    <span className="text-[#929CAB]">Environment Reconstruction:</span>{' '}
                    Python {inspectedCkpt.manifest.metadata.environment.python} ·{' '}
                    {(inspectedCkpt.manifest.metadata.environment.packages || []).join(', ')}
                  </p>
                )}
                <p>
                  <span className="text-[#929CAB]">SHA-256 Digest:</span>{' '}
                  <span className="text-emerald-400 break-all">{inspectedCkpt.manifest.integrity.hash}</span>
                </p>
                <p>
                  <span className="text-[#929CAB]">Status:</span>{' '}
                  <span
                    className={
                      inspectedCkpt.manifest.status === 'corrupted' ? 'text-rose-400' : 'text-emerald-400'
                    }
                  >
                    {inspectedCkpt.manifest.status}
                  </span>
                </p>
              </div>

              <div>
                <span className="text-[#AAB7C8] block mb-1 font-semibold uppercase">
                  Deserialized Portable State Payload:
                </span>
                <pre className="bg-[#030509] p-3 rounded-[10px] border border-[#252F3D] text-[#D9E0E8] overflow-x-auto text-[11px]">
                  {JSON.stringify(inspectedCkpt.state, null, 2)}
                </pre>
              </div>
            </div>

            <div className="p-4 border-t border-[#252F3D] flex justify-end">
              <button
                onClick={() => setInspectedCkpt(null)}
                className="px-4 py-1.5 rounded-[10px] bg-[#101827] border border-[#252F3D] hover:border-[#C8A96B] text-xs font-semibold text-[#F4F3EF]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <DynastyFooter />
    </div>
  );
}
