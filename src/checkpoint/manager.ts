import { CheckpointManifest } from '../types/relay';
import { CheckpointError, RecoveryError } from '../core/exceptions';
import { StateSerializer } from './serializer';
import { CheckpointValidator } from './validator';

export class CheckpointManager {
  private serializer = new StateSerializer();
  private validator = new CheckpointValidator();

  // Persistent external storage simulation (in-memory + localStorage sync)
  private manifests: Map<string, CheckpointManifest> = new Map(); // key: `${job_id}:${checkpoint_id}`
  private states: Map<string, string> = new Map(); // key: `${job_id}:${checkpoint_id}`
  private latestPointers: Map<string, { checkpoint_id: string; global_step: number; updated_at: string }> = new Map();

  private persistEnabled: boolean;

  constructor(persistEnabled = true) {
    this.persistEnabled = persistEnabled;
    if (this.persistEnabled) {
      this.loadFromStorage();
    }
  }

  private loadFromStorage() {
    if (!this.persistEnabled) return;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const manifestsRaw = localStorage.getItem('dynasty_relay_manifests');
        const statesRaw = localStorage.getItem('dynasty_relay_states');
        const latestRaw = localStorage.getItem('dynasty_relay_latest');
        if (manifestsRaw) this.manifests = new Map(JSON.parse(manifestsRaw));
        if (statesRaw) this.states = new Map(JSON.parse(statesRaw));
        if (latestRaw) this.latestPointers = new Map(JSON.parse(latestRaw));
      }
    } catch (e) {
      console.warn('Could not restore from localStorage', e);
    }
  }

  private persist() {
    if (!this.persistEnabled) return;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem('dynasty_relay_manifests', JSON.stringify(Array.from(this.manifests.entries())));
        localStorage.setItem('dynasty_relay_states', JSON.stringify(Array.from(this.states.entries())));
        localStorage.setItem('dynasty_relay_latest', JSON.stringify(Array.from(this.latestPointers.entries())));
      }
    } catch (e) {
      console.warn('Could not save to localStorage', e);
    }
  }

  clearAll() {
    this.manifests.clear();
    this.states.clear();
    this.latestPointers.clear();
    this.persist();
  }

  createCheckpoint(
    job_id: string,
    workload_type: string,
    state: Record<string, any>,
    options: {
      provider?: string;
      global_step?: number;
      framework?: string;
      metadata?: Record<string, any>;
    } = {}
  ): CheckpointManifest {
    const provider = options.provider || 'local';
    const global_step = options.global_step || 0;
    const framework =
      options.framework ||
      (workload_type === 'pytorch_training'
        ? 'pytorch'
        : workload_type === 'llm_generation'
        ? 'transformers'
        : workload_type === 'image_generation' || workload_type === 'diffusion'
        ? 'diffusers'
        : workload_type === 'video_generation'
        ? 'diffusers-video'
        : workload_type === 'finetuning'
        ? 'peft-lora'
        : workload_type === 'data_processing'
        ? 'pyarrow-pandas'
        : workload_type === 'python_script'
        ? 'python-runtime'
        : 'generic');
    const envDependencies: Record<string, string[]> = {
      pytorch: ['torch>=2.3', 'safetensors>=0.4', 'numpy>=1.26'],
      transformers: ['torch>=2.3', 'transformers>=4.44', 'accelerate>=0.33'],
      diffusers: ['torch>=2.3', 'diffusers>=0.30', 'safetensors>=0.4'],
      'diffusers-video': ['torch>=2.3', 'diffusers>=0.30', 'imageio-ffmpeg>=0.5'],
      'peft-lora': ['torch>=2.3', 'peft>=0.12', 'bitsandbytes>=0.43'],
      'pyarrow-pandas': ['pyarrow>=17.0', 'pandas>=2.2'],
      'python-runtime': ['python>=3.11', 'pydantic>=2.8'],
      generic: ['python>=3.11'],
    };
    const metadata = {
      environment: {
        python: '3.11',
        framework,
        packages: envDependencies[framework] || envDependencies.generic,
      },
      ...(options.metadata || {}),
    };

    const checkpoint_id = `CKPT_${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
    const rawState = this.serializer.serialize(state);
    const digest = this.validator.hashString(rawState);

    // Save state payload
    const key = `${job_id}:${checkpoint_id}`;
    this.states.set(key, rawState);

    // Initial manifest
    const manifest: CheckpointManifest = {
      job_id,
      checkpoint_id,
      workload_type,
      status: 'pending',
      provider,
      global_step,
      framework,
      checkpoint_version: 1,
      size_bytes: rawState.length,
      integrity: {
        algorithm: 'sha256',
        hash: digest,
        verified: false,
      },
      created_at: new Date().toISOString(),
      metadata,
    };

    // Atomic verification before publishing latest pointer
    this.validator.verify(rawState, digest);
    manifest.status = 'verified';
    manifest.integrity.verified = true;

    this.manifests.set(key, manifest);

    // Update latest pointer atomically
    this.latestPointers.set(job_id, {
      checkpoint_id,
      global_step,
      updated_at: new Date().toISOString(),
    });

    this.persist();
    return manifest;
  }

  /**
   * Chaos engineering helper: simulate disk/storage bit-rot or tampering
   * on a stored checkpoint without updating its SHA-256 manifest hash.
   */
  corruptCheckpoint(job_id: string, checkpoint_id: string): void {
    const key = `${job_id}:${checkpoint_id}`;
    const raw = this.states.get(key);
    const manifest = this.manifests.get(key);
    if (!raw || !manifest) {
      throw new CheckpointError(`Cannot corrupt unknown checkpoint: ${checkpoint_id}`);
    }
    this.states.set(key, raw + '/*CORRUPTED_BYTES*/');
    manifest.status = 'corrupted';
    manifest.integrity.verified = false;
    this.manifests.set(key, manifest);
    this.persist();
  }

  verifyCheckpointIntegrity(job_id: string, checkpoint_id: string): boolean {
    const key = `${job_id}:${checkpoint_id}`;
    const manifest = this.loadManifest(job_id, checkpoint_id);
    const rawState = this.states.get(key);
    if (!rawState) {
      throw new CheckpointError(`State data missing for checkpoint: ${checkpoint_id}`);
    }
    return this.validator.verify(rawState, manifest.integrity.hash);
  }

  getLatest(job_id: string): CheckpointManifest | null {
    const latest = this.latestPointers.get(job_id);
    if (!latest) return null;
    return this.loadManifest(job_id, latest.checkpoint_id);
  }

  listCheckpoints(job_id: string): CheckpointManifest[] {
    const list: CheckpointManifest[] = [];
    for (const manifest of this.manifests.values()) {
      if (manifest.job_id === job_id) {
        list.push(manifest);
      }
    }
    return list.sort((a, b) => a.global_step - b.global_step);
  }

  listAllCheckpoints(): CheckpointManifest[] {
    return Array.from(this.manifests.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }

  loadManifest(job_id: string, checkpoint_id: string): CheckpointManifest {
    const key = `${job_id}:${checkpoint_id}`;
    const manifest = this.manifests.get(key);
    if (!manifest) {
      throw new CheckpointError(`Manifest not found: ${job_id}/${checkpoint_id}`);
    }
    return manifest;
  }

  loadState(job_id: string, checkpoint_id: string): Record<string, any> {
    const manifest = this.loadManifest(job_id, checkpoint_id);
    const key = `${job_id}:${checkpoint_id}`;
    const rawState = this.states.get(key);
    if (!rawState) {
      throw new CheckpointError(`State data missing for checkpoint: ${checkpoint_id}`);
    }

    // Always verify cryptographic hash before trusting checkpoint state
    this.validator.verify(rawState, manifest.integrity.hash);

    if (manifest.status !== 'verified') {
      throw new CheckpointError(`Checkpoint not verified: ${checkpoint_id}`);
    }
    return this.serializer.deserialize(rawState);
  }

  /**
   * Retrieve the latest valid, integrity-verified checkpoint.
   * If the newest checkpoint is corrupted, falls back to the most recent
   * uncorrupted verified checkpoint so recovery never uses bad state.
   */
  restoreLatest(job_id: string): {
    manifest: CheckpointManifest;
    state: Record<string, any>;
    skippedCorrupted: string[];
  } {
    const candidates = this.listCheckpoints(job_id).slice().reverse();
    if (candidates.length === 0) {
      throw new RecoveryError(`No verified checkpoint for job ${job_id}`);
    }

    const skippedCorrupted: string[] = [];
    for (const candidate of candidates) {
      try {
        const state = this.loadState(job_id, candidate.checkpoint_id);
        return { manifest: candidate, state, skippedCorrupted };
      } catch {
        skippedCorrupted.push(candidate.checkpoint_id);
      }
    }

    throw new RecoveryError(
      `All checkpoints failed SHA-256 integrity validation (${skippedCorrupted.join(', ')})`
    );
  }
}
