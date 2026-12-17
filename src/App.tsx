import React, { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  ExternalLink,
  Flame,
  HardDrive,
  Hash,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Terminal,
  Zap,
  Sparkles,
  ChevronRight,
  XCircle,
  Copy,
  Check
} from 'lucide-react';

import { RelayOrchestrator } from './core/orchestrator';
import { Job, JobStatus, CheckpointManifest } from './types/relay';
import {
  LocalProvider,
  SimulatedColabProvider,
  SimulatedKaggleProvider
} from './providers/adapters';
import { runAllTests, TestResult } from './tests/runner';

// Global orchestrator instance
const colabProvider = new SimulatedColabProvider();
const kaggleProvider = new SimulatedKaggleProvider();
const localProvider = new LocalProvider();
const orchestrator = new RelayOrchestrator([colabProvider, kaggleProvider, localProvider]);

export default function App() {
  const [activeTab, setActiveTab] = useState<'relay' | 'jobs' | 'checkpoints' | 'providers' | 'tests'>('relay');
  const [currentJob, setCurrentJob] = useState<Job | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [demoStep, setDemoStep] = useState<number>(0);
  const [checkpoints, setCheckpoints] = useState<CheckpointManifest[]>([]);
  const [testResults, setTestResults] = useState<TestResult[]>([]);
  const [runningTests, setRunningTests] = useState(false);
  const [logs, setLogs] = useState<Array<{ time: string; text: string; type?: 'info' | 'warn' | 'success' | 'error' }>>([]);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  // Custom Job form
  const [formSteps, setFormSteps] = useState(30);
  const [formCkptEvery, setFormCkptEvery] = useState(5);
  const [formProvider, setFormProvider] = useState<'colab' | 'kaggle' | 'local'>('colab');
  const [formFailStep, setFormFailStep] = useState<number | ''>(17);

  // Selected checkpoint for drawer modal
  const [inspectedCkpt, setInspectedCkpt] = useState<{ manifest: CheckpointManifest; state: any } | null>(null);

  const logsEndRef = useRef<HTMLDivElement>(null);

  const addLog = (text: string, type: 'info' | 'warn' | 'success' | 'error' = 'info') => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [...prev.slice(-99), { time, text, type }]);
  };

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // Initial load
  useEffect(() => {
    addLog('Universal Free-Tier Relay initialized with Colab, Kaggle, and Local adapters.', 'info');
    runTestSuite();
  }, []);

  const refreshCheckpoints = (jobId?: string) => {
    if (jobId) {
      setCheckpoints(orchestrator.checkpoints.listCheckpoints(jobId));
    } else if (currentJob) {
      setCheckpoints(orchestrator.checkpoints.listCheckpoints(currentJob.job_id));
    }
  };

  // Run full demo sequence as described in scripts/demo_recovery.py
  const handleStartDemo = async () => {
    if (isRunning) return;
    setIsRunning(true);
    setLogs([]);
    addLog('🚀 Starting Cloud Dynasty Relay recovery demo (Colab ➔ Kaggle Failover)...', 'info');

    // 1. Submit job to Colab
    colabProvider.revive();
    kaggleProvider.revive();
    const job = orchestrator.submit({
      total_steps: 30,
      checkpoint_every: 5,
      preferred_provider: 'colab',
    });
    setCurrentJob({ ...job });
    setDemoStep(1);
    addLog(`[Step 1] Submitted job ${job.job_id} assigned to Simulated Colab (T4 GPU).`, 'info');
    await new Promise((r) => setTimeout(r, 600));

    // 2. Step through until step 17 failure
    addLog('[Step 2] Executing workload steps towards failure threshold at step 17...', 'info');
    let active = job;
    for (let s = 1; s <= 17; s++) {
      if (s === 17) {
        active = orchestrator.runUntil(active.job_id, { simulate_failure_at: 17 });
        setCurrentJob({ ...active });
        refreshCheckpoints(active.job_id);
        addLog(`💥 Step 17: Colab free-tier session disconnected! Status: ${active.status}`, 'error');
        const latest = orchestrator.checkpoints.getLatest(active.job_id);
        addLog(`🛡️ Latest verified checkpoint retrieved: Step ${latest?.global_step} (${latest?.checkpoint_id}) with SHA-256: ${latest?.integrity.hash.substring(0, 16)}...`, 'warn');
        break;
      } else {
        active = orchestrator.runUntil(active.job_id, { max_steps: s });
        setCurrentJob({ ...active });
        refreshCheckpoints(active.job_id);
        if (s % 5 === 0) {
          addLog(`💾 Checkpoint created and verified at step ${s} (SHA-256 integrity passed)`, 'success');
        }
        await new Promise((r) => setTimeout(r, 120));
      }
    }

    setDemoStep(2);
    await new Promise((r) => setTimeout(r, 900));

    // 3. Recover onto Kaggle
    addLog('🔄 [Step 3] Initiating hybrid failover to Simulated Kaggle (Dual T4)...', 'info');
    active = orchestrator.recover(active.job_id, 'kaggle');
    setCurrentJob({ ...active });
    setDemoStep(3);
    addLog(`✅ Environment restored! Job resumed seamlessly from verified step ${active.current_step} on Kaggle.`, 'success');
    await new Promise((r) => setTimeout(r, 900));

    // 4. Complete to step 30
    addLog('🏁 [Step 4] Resuming execution on Kaggle to complete remaining 20 steps...', 'info');
    for (let s = active.current_step + 1; s <= 30; s++) {
      active = orchestrator.runUntil(active.job_id, { max_steps: s });
      setCurrentJob({ ...active });
      refreshCheckpoints(active.job_id);
      if (s % 5 === 0) {
        addLog(`💾 Checkpoint committed at step ${s} on Kaggle (Verified)`, 'success');
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    addLog(`🎉 Job completed successfully! 30/30 steps processed with ZERO loss of committed work.`, 'success');
    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#c8a96b', '#e6cb8f', '#315d91', '#6550a0']
    });
    setDemoStep(4);
    setIsRunning(false);
  };

  const handleStepSingle = () => {
    if (!currentJob || currentJob.status === JobStatus.COMPLETED) return;
    try {
      const nextStep = currentJob.current_step + 1;
      const updated = orchestrator.runUntil(currentJob.job_id, { max_steps: nextStep });
      setCurrentJob({ ...updated });
      refreshCheckpoints(updated.job_id);
      addLog(`Step ${updated.current_step}/${updated.total_steps} executed on ${updated.provider} (Status: ${updated.status})`, 'info');
    } catch (e: any) {
      addLog(`Error executing step: ${e.message}`, 'error');
    }
  };

  const handleRecoverNow = (providerChoice = 'kaggle') => {
    if (!currentJob) return;
    try {
      addLog(`Initiating manual recovery for job ${currentJob.job_id} onto ${providerChoice}...`, 'info');
      const recovered = orchestrator.recover(currentJob.job_id, providerChoice);
      setCurrentJob({ ...recovered });
      refreshCheckpoints(recovered.job_id);
      addLog(`Successfully recovered on ${recovered.provider} from step ${recovered.current_step}!`, 'success');
    } catch (e: any) {
      addLog(`Recovery error: ${e.message}`, 'error');
    }
  };

  const handleCreateCustomJob = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const job = orchestrator.submit({
        total_steps: Number(formSteps),
        checkpoint_every: Number(formCkptEvery),
        preferred_provider: formProvider,
      });
      setCurrentJob({ ...job });
      refreshCheckpoints(job.job_id);
      setActiveTab('relay');
      addLog(`Custom Job ${job.job_id} created with ${job.total_steps} steps, checkpointing every ${formCkptEvery} steps on ${formProvider}.`, 'success');
    } catch (err: any) {
      addLog(`Failed to create job: ${err.message}`, 'error');
    }
  };

  const runTestSuite = async () => {
    setRunningTests(true);
    addLog('Running automated verification suite (pytest replica)...', 'info');
    try {
      const results = await runAllTests();
      setTestResults(results);
      const passedCount = results.filter((r) => r.status === 'passed').length;
      addLog(`Verification complete: ${passedCount}/${results.length} test suites passed.`, 'success');
    } catch (e: any) {
      addLog(`Test run failed: ${e.message}`, 'error');
    } finally {
      setRunningTests(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedHash(text);
    setTimeout(() => setCopiedHash(null), 2000);
  };

  const inspectCheckpointDetails = (ckpt: CheckpointManifest) => {
    try {
      const state = orchestrator.checkpoints.loadState(ckpt.job_id, ckpt.checkpoint_id);
      setInspectedCkpt({ manifest: ckpt, state });
    } catch (err: any) {
      addLog(`Inspection failed: ${err.message}`, 'error');
    }
  };

  const getStatusBadge = (status: JobStatus) => {
    switch (status) {
      case JobStatus.COMPLETED:
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" /> Completed</span>;
      case JobStatus.RUNNING:
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 flex items-center gap-1.5"><Activity className="w-3.5 h-3.5 animate-pulse" /> Running</span>;
      case JobStatus.CHECKPOINTING:
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1.5"><HardDrive className="w-3.5 h-3.5 animate-bounce" /> Checkpointing</span>;
      case JobStatus.FAILURE_DETECTED:
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" /> Disconnected</span>;
      case JobStatus.RECOVERY_PENDING:
      case JobStatus.CHECKPOINT_VALIDATION:
      case JobStatus.PROVIDER_SELECTION:
      case JobStatus.ENVIRONMENT_RESTORATION:
      case JobStatus.RESUMING:
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 flex items-center gap-1.5"><RotateCcw className="w-3.5 h-3.5 animate-spin" /> {status}</span>;
      default:
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-slate-700/50 text-slate-300 border border-slate-600">{status}</span>;
    }
  };

  return (
    <div className="min-h-screen bg-[#030509] text-slate-100 celestial-bg flex flex-col font-sans">
      {/* Top Banner Navigation */}
      <header className="border-b border-[#c8a96b]/20 bg-[#080f1d]/90 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Brand Logo & Name */}
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-[#c8a96b] via-[#315d91] to-[#6550a0] p-[1px] dynasty-glow-gold flex items-center justify-center">
                <div className="w-full h-full bg-[#080f1d] rounded-lg flex items-center justify-center">
                  <Flame className="w-5 h-5 text-[#c8a96b]" />
                </div>
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <span className="font-dynasty text-lg font-bold tracking-wider text-slate-100">
                    CLOUD DYNASTY
                  </span>
                  <span className="text-[10px] font-mono tracking-widest px-2 py-0.5 rounded bg-[#c8a96b]/20 text-[#c8a96b] border border-[#c8a96b]/30">
                    MVP v0.1.0
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 font-medium">Universal Free-Tier Relay · Checkpoint Recovery</p>
              </div>
            </div>

            {/* Navigation Tabs */}
            <nav className="flex space-x-1 sm:space-x-2">
              <button
                onClick={() => setActiveTab('relay')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  activeTab === 'relay'
                    ? 'bg-[#c8a96b] text-[#030509] shadow-lg shadow-[#c8a96b]/20'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Live Relay</span>
              </button>

              <button
                onClick={() => setActiveTab('jobs')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  activeTab === 'jobs'
                    ? 'bg-[#c8a96b] text-[#030509] shadow-lg shadow-[#c8a96b]/20'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>New Job</span>
              </button>

              <button
                onClick={() => {
                  refreshCheckpoints();
                  setActiveTab('checkpoints');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  activeTab === 'checkpoints'
                    ? 'bg-[#c8a96b] text-[#030509] shadow-lg shadow-[#c8a96b]/20'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Checkpoints</span>
                {checkpoints.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-slate-900/60">
                    {checkpoints.length}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveTab('providers')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  activeTab === 'providers'
                    ? 'bg-[#c8a96b] text-[#030509] shadow-lg shadow-[#c8a96b]/20'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <Server className="w-3.5 h-3.5" />
                <span>Fleet & Nodes</span>
              </button>

              <button
                onClick={() => setActiveTab('tests')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  activeTab === 'tests'
                    ? 'bg-[#c8a96b] text-[#030509] shadow-lg shadow-[#c8a96b]/20'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Verification</span>
              </button>
            </nav>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* TAB 1: LIVE RELAY ORCHESTRATION CONSOLE */}
        {activeTab === 'relay' && (
          <div className="space-y-6">
            {/* Top Stats & Quick Action */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-[#080f1d]/80 border border-[#c8a96b]/30 rounded-xl p-4 flex flex-col justify-between dynasty-glow-gold">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wider text-slate-400 font-mono">Job Status</span>
                  <Activity className="w-4 h-4 text-[#c8a96b]" />
                </div>
                <div className="mt-2">
                  <div className="text-xl font-bold font-mono text-slate-100">
                    {currentJob ? currentJob.status : 'IDLE'}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    {currentJob ? `ID: ${currentJob.job_id}` : 'Ready for execution'}
                  </div>
                </div>
              </div>

              <div className="bg-[#080f1d]/80 border border-[#315d91]/40 rounded-xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wider text-slate-400 font-mono">Current Provider</span>
                  <Server className="w-4 h-4 text-[#315d91]" />
                </div>
                <div className="mt-2">
                  <div className="text-xl font-bold font-mono text-slate-100 uppercase">
                    {currentJob?.provider || 'None'}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    {currentJob?.worker_id ? `Worker: ${currentJob.worker_id}` : 'Standby'}
                  </div>
                </div>
              </div>

              <div className="bg-[#080f1d]/80 border border-[#6550a0]/40 rounded-xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wider text-slate-400 font-mono">Progress & Integrity</span>
                  <ShieldCheck className="w-4 h-4 text-[#6550a0]" />
                </div>
                <div className="mt-2">
                  <div className="text-xl font-bold font-mono text-slate-100">
                    {currentJob ? `${currentJob.current_step} / ${currentJob.total_steps}` : '0 / 0'}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    {checkpoints.length} verified checkpoints committed
                  </div>
                </div>
              </div>

              <div className="bg-gradient-to-br from-[#c8a96b]/20 via-[#080f1d] to-[#080f1d] border border-[#c8a96b]/40 rounded-xl p-4 flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold text-[#c8a96b] uppercase tracking-wider">Demo Scenario</span>
                  <p className="text-xs text-slate-300 mt-1">Colab ➔ Interruption ➔ Kaggle Recovery</p>
                </div>
                <button
                  disabled={isRunning}
                  onClick={handleStartDemo}
                  className={`mt-3 w-full py-2 px-3 rounded-lg text-xs font-bold tracking-wide uppercase transition-all flex items-center justify-center gap-1.5 ${
                    isRunning
                      ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      : 'bg-[#c8a96b] text-[#030509] hover:bg-[#e6cb8f] shadow-lg shadow-[#c8a96b]/20 active:scale-98'
                  }`}
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {isRunning ? 'Running Simulation...' : 'Run Recovery Demo'}
                </button>
              </div>
            </div>

            {/* Visual Node Failover Pipeline */}
            <div className="bg-[#080f1d]/90 border border-slate-800/80 rounded-xl p-5 shadow-xl">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center space-x-2">
                  <Cpu className="w-4 h-4 text-[#c8a96b]" />
                  <h2 className="font-dynasty text-sm font-semibold tracking-wide text-slate-200">
                    Hybrid Compute Relay Topology
                  </h2>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  Automatic SHA-256 State Handoff
                </span>
              </div>

              {/* Providers Flow Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 relative">
                {/* Node 1: Colab */}
                <div
                  className={`border rounded-xl p-4 transition-all relative ${
                    currentJob?.provider === 'colab'
                      ? 'border-[#c8a96b] bg-[#c8a96b]/10 dynasty-glow-gold'
                      : 'border-slate-800 bg-slate-900/40 opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                      Simulated Colab
                    </span>
                    <span className={`w-2 h-2 rounded-full ${colabProvider.alive ? 'bg-emerald-400' : 'bg-rose-500 animate-ping'}`} />
                  </div>
                  <div className="text-[11px] text-slate-300 mt-2 space-y-1">
                    <p>• GPU: Tesla T4 (16GB VRAM)</p>
                    <p>• RAM: 12GB · CPU: 2 Cores</p>
                    <p className="text-amber-300/80">• Free tier session ceiling: ~12h</p>
                  </div>
                  {currentJob?.provider === 'colab' && (
                    <div className="mt-3 pt-2 border-t border-[#c8a96b]/20 flex items-center justify-between text-[11px]">
                      <span className="text-[#c8a96b] font-medium animate-pulse">● Active Worker</span>
                      <span className="font-mono text-slate-300">Step {currentJob.current_step}</span>
                    </div>
                  )}
                </div>

                {/* Node 2: Kaggle */}
                <div
                  className={`border rounded-xl p-4 transition-all relative ${
                    currentJob?.provider === 'kaggle'
                      ? 'border-[#315d91] bg-[#315d91]/20 dynasty-glow-blue'
                      : 'border-slate-800 bg-slate-900/40 opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-sky-400">
                      Simulated Kaggle
                    </span>
                    <span className={`w-2 h-2 rounded-full ${kaggleProvider.alive ? 'bg-emerald-400' : 'bg-rose-500'}`} />
                  </div>
                  <div className="text-[11px] text-slate-300 mt-2 space-y-1">
                    <p>• GPU: Dual Tesla T4 (2x 16GB)</p>
                    <p>• RAM: 29GB · CPU: 4 Cores</p>
                    <p className="text-sky-300/80">• Quota: ~30 GPU-h/week</p>
                  </div>
                  {currentJob?.provider === 'kaggle' && (
                    <div className="mt-3 pt-2 border-t border-[#315d91]/30 flex items-center justify-between text-[11px]">
                      <span className="text-sky-400 font-medium animate-pulse">● Active Worker (Failover)</span>
                      <span className="font-mono text-slate-300">Step {currentJob.current_step}</span>
                    </div>
                  )}
                </div>

                {/* Node 3: Local Agent */}
                <div
                  className={`border rounded-xl p-4 transition-all relative ${
                    currentJob?.provider === 'local'
                      ? 'border-[#6550a0] bg-[#6550a0]/20 dynasty-glow-violet'
                      : 'border-slate-800 bg-slate-900/40 opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-purple-400">
                      Local Worker Agent
                    </span>
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  </div>
                  <div className="text-[11px] text-slate-300 mt-2 space-y-1">
                    <p>• Runtime: Web / Local Agent</p>
                    <p>• RAM: 8GB · CPU: 4 Cores</p>
                    <p className="text-purple-300/80">• Zero session timeout fallback</p>
                  </div>
                  {currentJob?.provider === 'local' && (
                    <div className="mt-3 pt-2 border-t border-[#6550a0]/30 flex items-center justify-between text-[11px]">
                      <span className="text-purple-400 font-medium">● Active Worker</span>
                      <span className="font-mono text-slate-300">Step {currentJob.current_step}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Progress Bar & Manual Controls */}
              {currentJob && (
                <div className="mt-6 pt-5 border-t border-slate-800">
                  <div className="flex items-center justify-between text-xs font-mono mb-2">
                    <div className="flex items-center space-x-2">
                      <span className="text-slate-400">Workload Execution:</span>
                      <span className="text-white font-bold">{currentJob.current_step} / {currentJob.total_steps} Steps</span>
                      <span className="text-[#c8a96b]">({Math.round((currentJob.current_step / currentJob.total_steps) * 100)}%)</span>
                    </div>
                    <div>{getStatusBadge(currentJob.status)}</div>
                  </div>

                  {/* Visual Bar */}
                  <div className="w-full h-3 bg-slate-950 rounded-full overflow-hidden p-0.5 border border-slate-800">
                    <div
                      className="h-full bg-gradient-to-r from-[#c8a96b] via-[#315d91] to-[#6550a0] rounded-full transition-all duration-300 shadow-sm"
                      style={{ width: `${Math.min(100, (currentJob.current_step / currentJob.total_steps) * 100)}%` }}
                    />
                  </div>

                  {/* Manual Stepping & Recovery Actions */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center space-x-2">
                      <button
                        disabled={isRunning || currentJob.status === JobStatus.COMPLETED || currentJob.status === JobStatus.FAILURE_DETECTED}
                        onClick={handleStepSingle}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 disabled:opacity-40 transition-all flex items-center gap-1"
                      >
                        <ChevronRight className="w-3.5 h-3.5" /> Step Once
                      </button>

                      {currentJob.status === JobStatus.FAILURE_DETECTED && (
                        <button
                          onClick={() => handleRecoverNow('kaggle')}
                          className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-lg shadow-emerald-900/30 transition-all flex items-center gap-1.5 animate-pulse"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Recover onto Kaggle
                        </button>
                      )}

                      {currentJob.status === JobStatus.FAILURE_DETECTED && (
                        <button
                          onClick={() => handleRecoverNow('local')}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 border border-slate-700 transition-all"
                        >
                          Fallback to Local
                        </button>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-400 font-mono">
                      Checkpoint interval: every {currentJob.config.checkpoint_every || 5} steps
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Split Grid: Live Event Log + Checkpoint Inspector */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Event Logs Terminal */}
              <div className="bg-[#080f1d] border border-slate-800 rounded-xl p-4 flex flex-col h-[320px] shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 mb-2">
                  <div className="flex items-center space-x-2">
                    <Terminal className="w-4 h-4 text-[#c8a96b]" />
                    <span className="text-xs font-mono font-semibold tracking-wider text-slate-300">
                      LIVE RELAY EVENT LOG
                    </span>
                  </div>
                  <button
                    onClick={() => setLogs([])}
                    className="text-[10px] text-slate-500 hover:text-slate-300 font-mono"
                  >
                    Clear
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto space-y-1.5 pr-2 font-mono text-[11px]">
                  {logs.length === 0 ? (
                    <div className="text-slate-600 italic py-8 text-center">No events yet. Click 'Run Recovery Demo' above.</div>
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
                            : 'text-slate-300'
                        }`}
                      >
                        <span className="text-slate-600 mr-2">[{log.time}]</span>
                        {log.text}
                      </div>
                    ))
                  )}
                  <div ref={logsEndRef} />
                </div>
              </div>

              {/* Recent Checkpoints & SHA-256 Integrity */}
              <div className="bg-[#080f1d] border border-slate-800 rounded-xl p-4 flex flex-col h-[320px] shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 mb-2">
                  <div className="flex items-center space-x-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span className="text-xs font-mono font-semibold tracking-wider text-slate-300">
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
                      No checkpoints created yet. Workload generates checkpoints periodically.
                    </div>
                  ) : (
                    checkpoints.slice().reverse().map((ckpt) => (
                      <div
                        key={ckpt.checkpoint_id}
                        className="bg-slate-900/60 border border-slate-800 hover:border-[#c8a96b]/40 rounded-lg p-2.5 transition-all flex items-center justify-between group"
                      >
                        <div className="min-w-0 pr-2">
                          <div className="flex items-center space-x-2">
                            <span className="font-mono text-xs font-bold text-slate-200">
                              Step {ckpt.global_step}
                            </span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 uppercase">
                              {ckpt.provider}
                            </span>
                            <span className="text-[10px] text-emerald-400 flex items-center gap-1 font-semibold">
                              <CheckCircle2 className="w-3 h-3" /> Verified
                            </span>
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

        {/* TAB 2: CUSTOM JOB DISPATCHER */}
        {activeTab === 'jobs' && (
          <div className="max-w-2xl mx-auto bg-[#080f1d] border border-slate-800 rounded-xl p-6 shadow-2xl">
            <div className="flex items-center space-x-3 pb-4 border-b border-slate-800 mb-6">
              <div className="w-9 h-9 rounded-lg bg-[#c8a96b]/20 text-[#c8a96b] flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-dynasty text-base font-bold text-slate-100">
                  Dispatch New Workload
                </h2>
                <p className="text-xs text-slate-400">
                  Configure execution bounds, checkpoint cadence, and target free-tier provider.
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateCustomJob} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5 font-mono">
                  Total Workload Steps
                </label>
                <input
                  type="number"
                  min="5"
                  max="500"
                  value={formSteps}
                  onChange={(e) => setFormSteps(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-[#c8a96b]"
                />
                <span className="text-[11px] text-slate-500">Number of discrete deterministic steps in the workload.</span>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5 font-mono">
                  Atomic Checkpoint Interval
                </label>
                <input
                  type="number"
                  min="1"
                  max={formSteps}
                  value={formCkptEvery}
                  onChange={(e) => setFormCkptEvery(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-[#c8a96b]"
                />
                <span className="text-[11px] text-slate-500">Frequency at which full state is serialized and SHA-256 hashed.</span>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5 font-mono">
                  Initial Target Provider
                </label>
                <div className="grid grid-cols-3 gap-3">
                  {(['colab', 'kaggle', 'local'] as const).map((prov) => (
                    <button
                      type="button"
                      key={prov}
                      onClick={() => setFormProvider(prov)}
                      className={`p-3 rounded-lg border text-left text-xs font-semibold uppercase font-mono transition-all ${
                        formProvider === prov
                          ? 'border-[#c8a96b] bg-[#c8a96b]/20 text-[#c8a96b]'
                          : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:bg-slate-800'
                      }`}
                    >
                      <div className="font-bold">{prov}</div>
                      <div className="text-[10px] text-slate-400 lowercase capitalize">
                        {prov === 'colab' ? 'Tesla T4' : prov === 'kaggle' ? 'Dual T4' : 'CPU Local'}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800">
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-[#c8a96b] hover:bg-[#e6cb8f] text-[#030509] font-bold text-xs uppercase tracking-wider transition-all shadow-lg shadow-[#c8a96b]/20 flex items-center justify-center gap-2"
                >
                  <Play className="w-4 h-4 fill-current" /> Submit & Initialize State Machine
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 3: CHECKPOINT VAULT */}
        {activeTab === 'checkpoints' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h2 className="font-dynasty text-base font-bold text-slate-100">
                  State Plane · Checkpoint Storage
                </h2>
                <p className="text-xs text-slate-400">
                  Atomic manifests with cryptographic SHA-256 verification and latest pointer tracking.
                </p>
              </div>
              <button
                onClick={() => {
                  orchestrator.checkpoints.clearAll();
                  setCheckpoints([]);
                  addLog('Checkpoint storage wiped cleanly.', 'info');
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-950/40 border border-rose-800/40 text-rose-300 text-xs font-semibold hover:bg-rose-900/50"
              >
                Clear Storage
              </button>
            </div>

            {checkpoints.length === 0 ? (
              <div className="bg-[#080f1d] border border-slate-800 rounded-xl p-12 text-center">
                <ShieldCheck className="w-10 h-10 text-slate-600 mx-auto mb-2" />
                <h3 className="text-sm font-semibold text-slate-300">No checkpoints available</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  Run the interactive demo or submit a new job to produce atomic checkpoints.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {checkpoints.map((ckpt) => (
                  <div
                    key={ckpt.checkpoint_id}
                    className="bg-[#080f1d] border border-slate-800 rounded-xl p-4 space-y-3 hover:border-[#c8a96b]/40 transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-[#c8a96b]">
                        {ckpt.checkpoint_id}
                      </span>
                      <span className="text-[10px] font-semibold text-emerald-400 bg-emerald-950/40 border border-emerald-800/40 px-2 py-0.5 rounded-full">
                        {ckpt.status}
                      </span>
                    </div>

                    <div className="text-xs space-y-1 text-slate-300">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Global Step:</span>
                        <span className="font-mono font-bold text-white">{ckpt.global_step}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Provider:</span>
                        <span className="font-mono uppercase">{ckpt.provider}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Created:</span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {new Date(ckpt.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                    </div>

                    <div className="bg-slate-950/80 rounded p-2 text-[10px] font-mono text-slate-400 break-all border border-slate-800">
                      <span className="text-[#c8a96b] block font-semibold mb-0.5">SHA-256 Digest:</span>
                      {ckpt.integrity.hash}
                    </div>

                    <button
                      onClick={() => inspectCheckpointDetails(ckpt)}
                      className="w-full py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-all"
                    >
                      View State Payload
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: PROVIDERS & FLEET HEALTH */}
        {activeTab === 'providers' && (
          <div className="space-y-6">
            <div className="pb-3 border-b border-slate-800">
              <h2 className="font-dynasty text-base font-bold text-slate-100">
                Execution Plane · Provider Adapters
              </h2>
              <p className="text-xs text-slate-400">
                Provider-independent adapter interface managing health checks, resource envelopes, and session limits.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Colab Adapter */}
              <div className="bg-[#080f1d] border border-amber-900/40 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Server className="w-4 h-4 text-amber-400" />
                    <h3 className="font-bold text-sm text-slate-100 uppercase tracking-wide">
                      Simulated Colab
                    </h3>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-mono ${colabProvider.alive ? 'bg-emerald-950 text-emerald-300 border border-emerald-800' : 'bg-rose-950 text-rose-300 border border-rose-800'}`}>
                    {colabProvider.alive ? 'ONLINE' : 'DISCONNECTED'}
                  </span>
                </div>

                <div className="space-y-2 text-xs text-slate-300">
                  <div className="flex justify-between border-b border-slate-800 py-1">
                    <span className="text-slate-500">GPU Hardware:</span>
                    <span className="font-mono text-amber-300">Tesla T4</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800 py-1">
                    <span className="text-slate-500">VRAM:</span>
                    <span className="font-mono">16.0 GB</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800 py-1">
                    <span className="text-slate-500">System RAM:</span>
                    <span className="font-mono">12.0 GB</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800 py-1">
                    <span className="text-slate-500">CPU Cores:</span>
                    <span className="font-mono">2 vCPU</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Session Ceiling:</span>
                    <span className="font-mono text-amber-400">~12h Max</span>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    onClick={() => {
                      if (colabProvider.alive) {
                        colabProvider.forceDisconnect();
                        addLog('Simulated Colab forced into disconnected state.', 'warn');
                      } else {
                        colabProvider.revive();
                        addLog('Simulated Colab revived.', 'success');
                      }
                    }}
                    className={`w-full py-1.5 rounded text-xs font-semibold transition-all ${
                      colabProvider.alive
                        ? 'bg-rose-950/60 border border-rose-800/60 text-rose-300 hover:bg-rose-900/70'
                        : 'bg-emerald-950/60 border border-emerald-800/60 text-emerald-300 hover:bg-emerald-900/70'
                    }`}
                  >
                    {colabProvider.alive ? 'Inject Session Disconnect' : 'Revive Colab Session'}
                  </button>
                </div>
              </div>

              {/* Kaggle Adapter */}
              <div className="bg-[#080f1d] border border-sky-900/40 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Server className="w-4 h-4 text-sky-400" />
                    <h3 className="font-bold text-sm text-slate-100 uppercase tracking-wide">
                      Simulated Kaggle
                    </h3>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-mono ${kaggleProvider.alive ? 'bg-emerald-950 text-emerald-300 border border-emerald-800' : 'bg-rose-950 text-rose-300 border border-rose-800'}`}>
                    {kaggleProvider.alive ? 'ONLINE' : 'DISCONNECTED'}
                  </span>
                </div>

                <div className="space-y-2 text-xs text-slate-300">
                  <div className="flex justify-between border-b border-slate-800 py-1">
                    <span className="text-slate-500">GPU Hardware:</span>
                    <span className="font-mono text-sky-300">Tesla T4 x2</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800 py-1">
                    <span className="text-slate-500">VRAM:</span>
                    <span className="font-mono">16.0 GB (per GPU)</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800 py-1">
                    <span className="text-slate-500">System RAM:</span>
                    <span className="font-mono">29.0 GB</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800 py-1">
                    <span className="text-slate-500">CPU Cores:</span>
                    <span className="font-mono">4 vCPU</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Weekly Quota:</span>
                    <span className="font-mono text-sky-400">~30 GPU-h/wk</span>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    onClick={() => {
                      if (kaggleProvider.alive) {
                        kaggleProvider.forceDisconnect();
                        addLog('Simulated Kaggle forced into disconnected state.', 'warn');
                      } else {
                        kaggleProvider.revive();
                        addLog('Simulated Kaggle revived.', 'success');
                      }
                    }}
                    className={`w-full py-1.5 rounded text-xs font-semibold transition-all ${
                      kaggleProvider.alive
                        ? 'bg-rose-950/60 border border-rose-800/60 text-rose-300 hover:bg-rose-900/70'
                        : 'bg-emerald-950/60 border border-emerald-800/60 text-emerald-300 hover:bg-emerald-900/70'
                    }`}
                  >
                    {kaggleProvider.alive ? 'Inject Session Disconnect' : 'Revive Kaggle Session'}
                  </button>
                </div>
              </div>

              {/* Local Adapter */}
              <div className="bg-[#080f1d] border border-purple-900/40 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <HardDrive className="w-4 h-4 text-purple-400" />
                    <h3 className="font-bold text-sm text-slate-100 uppercase tracking-wide">
                      Local PC Agent
                    </h3>
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded-full font-mono bg-emerald-950 text-emerald-300 border border-emerald-800">
                    PERMANENT
                  </span>
                </div>

                <div className="space-y-2 text-xs text-slate-300">
                  <div className="flex justify-between border-b border-slate-800 py-1">
                    <span className="text-slate-500">Hardware:</span>
                    <span className="font-mono text-purple-300">CPU Worker</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800 py-1">
                    <span className="text-slate-500">RAM:</span>
                    <span className="font-mono">8.0 GB</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800 py-1">
                    <span className="text-slate-500">CPU Cores:</span>
                    <span className="font-mono">4 Cores</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800 py-1">
                    <span className="text-slate-500">Environment:</span>
                    <span className="font-mono">Local / Browser Runtime</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Availability:</span>
                    <span className="font-mono text-emerald-400">100% Uncapped</span>
                  </div>
                </div>

                <div className="pt-2">
                  <div className="p-2 text-[11px] text-slate-400 bg-slate-900/60 rounded border border-slate-800 text-center">
                    Always healthy failover sanctuary
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: PYTEST VERIFICATION RUNNER */}
        {activeTab === 'tests' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h2 className="font-dynasty text-base font-bold text-slate-100">
                  Verification Suite · PyTest Equivalent
                </h2>
                <p className="text-xs text-slate-400">
                  Automated validation testing core orchestrator state transitions, failover resumption, and SHA-256 integrity.
                </p>
              </div>
              <button
                disabled={runningTests}
                onClick={runTestSuite}
                className="px-4 py-2 rounded-lg bg-[#c8a96b] hover:bg-[#e6cb8f] text-[#030509] font-bold text-xs uppercase tracking-wider transition-all shadow-lg shadow-[#c8a96b]/20 flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${runningTests ? 'animate-spin' : ''}`} />
                {runningTests ? 'Testing...' : 'Re-run Tests'}
              </button>
            </div>

            <div className="space-y-3">
              {testResults.map((t, idx) => (
                <div
                  key={idx}
                  className="bg-[#080f1d] border border-slate-800 rounded-xl p-4 flex items-start justify-between hover:border-slate-700 transition-all"
                >
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <span className="text-emerald-400">
                        {t.status === 'passed' ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4 text-rose-500" />}
                      </span>
                      <span className="font-mono text-sm font-bold text-white">
                        {t.name}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400 uppercase">
                        {t.category}
                      </span>
                    </div>
                    {t.details && (
                      <p className="text-xs text-slate-400 pl-6">{t.details}</p>
                    )}
                    {t.error && (
                      <p className="text-xs text-rose-400 pl-6 font-mono font-semibold">Error: {t.error}</p>
                    )}
                  </div>
                  <span className="text-xs font-mono text-slate-500 shrink-0">
                    {t.durationMs}ms
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Inspect Checkpoint Modal */}
      {inspectedCkpt && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#080f1d] border border-[#c8a96b]/40 rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden dynasty-glow-gold">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <ShieldCheck className="w-5 h-5 text-[#c8a96b]" />
                <h3 className="font-mono font-bold text-sm text-white">
                  Checkpoint Inspector: {inspectedCkpt.manifest.checkpoint_id}
                </h3>
              </div>
              <button
                onClick={() => setInspectedCkpt(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs font-mono">
              <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 space-y-1 text-slate-300">
                <p><span className="text-slate-500">Job ID:</span> {inspectedCkpt.manifest.job_id}</p>
                <p><span className="text-slate-500">Global Step:</span> {inspectedCkpt.manifest.global_step}</p>
                <p><span className="text-slate-500">Provider:</span> {inspectedCkpt.manifest.provider}</p>
                <p><span className="text-slate-500">Integrity Algorithm:</span> {inspectedCkpt.manifest.integrity.algorithm}</p>
                <p><span className="text-slate-500">SHA-256 Digest:</span> <span className="text-emerald-400">{inspectedCkpt.manifest.integrity.hash}</span></p>
                <p><span className="text-slate-500">Verified:</span> <span className="text-emerald-400">true</span></p>
              </div>

              <div>
                <span className="text-slate-400 block mb-1 font-semibold uppercase">Deserialized State Payload:</span>
                <pre className="bg-slate-950 p-3 rounded-lg border border-slate-800 text-slate-200 overflow-x-auto text-[11px]">
                  {JSON.stringify(inspectedCkpt.state, null, 2)}
                </pre>
              </div>
            </div>

            <div className="p-4 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setInspectedCkpt(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-[#080f1d]/60 py-4 mt-auto">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between text-[11px] text-slate-500">
          <div>
            Cloud Dynasty Intelligence · Minimum Generation Loss via Verified Checkpoints
          </div>
          <div className="flex items-center space-x-4 mt-2 sm:mt-0 font-mono">
            <span>Runtime: Node.js 22 / Vite</span>
            <span>Port: 3000</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
