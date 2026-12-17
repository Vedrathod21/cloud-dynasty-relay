import { CheckpointManifest } from '../types/relay';
import { CheckpointError, RecoveryError } from '../core/exceptions';
import { StateSerializer } from './serializer';
import { CheckpointValidator } from './validator';

export class CheckpointManager {
  private serializer = new StateSerializer();
  private validator = new CheckpointValidator();
  
  // Storage in memory (with localStorage sync for persistence across page reloads)
  private manifests: Map<string, CheckpointManifest> = new Map(); // key: `${job_id}:${checkpoint_id}`
  private states: Map<string, string> = new Map(); // key: `${job_id}:${checkpoint_id}`
  private latestPointers: Map<string, { checkpoint_id: string; global_step: number; updated_at: string }> = new Map();

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage() {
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
      metadata?: Record<string, any>;
    } = {}
  ): CheckpointManifest {
    const provider = options.provider || 'local';
    const global_step = options.global_step || 0;
    const metadata = options.metadata || {};

    const checkpoint_id = `CKPT_${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
    const rawState = this.serializer.serialize(state);
    const digest = this.validator.hashString(rawState);

    // Save pending state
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
      framework: 'generic',
      checkpoint_version: 1,
      integrity: {
        algorithm: 'sha256',
        hash: digest,
        verified: false,
      },
      created_at: new Date().toISOString(),
      metadata,
    };

    // Verify integrity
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

  getLatest(job_id: string): CheckpointManifest | null {
    const latest = this.latestPointers.get(job_id);
    if (!latest) return null;
    return this.loadManifest(job_id, latest.checkpoint_id);
  }

  listCheckpoints(job_id: string): CheckpointManifest[] {
    const list: CheckpointManifest[] = [];
    for (const [key, manifest] of this.manifests.entries()) {
      if (manifest.job_id === job_id) {
        list.push(manifest);
      }
    }
    return list.sort((a, b) => a.global_step - b.global_step);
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
    if (manifest.status !== 'verified') {
      throw new CheckpointError(`Checkpoint not verified: ${checkpoint_id}`);
    }

    const key = `${job_id}:${checkpoint_id}`;
    const rawState = this.states.get(key);
    if (!rawState) {
      throw new CheckpointError(`State data missing for checkpoint: ${checkpoint_id}`);
    }

    this.validator.verify(rawState, manifest.integrity.hash);
    return this.serializer.deserialize(rawState);
  }

  restoreLatest(job_id: string): { manifest: CheckpointManifest; state: Record<string, any> } {
    const manifest = this.getLatest(job_id);
    if (!manifest) {
      throw new RecoveryError(`No verified checkpoint for job ${job_id}`);
    }
    const state = this.loadState(job_id, manifest.checkpoint_id);
    return { manifest, state };
  }
}
