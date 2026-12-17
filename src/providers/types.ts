import { ResourceInfo, WorkerInfo } from '../types/relay';

export abstract class ComputeProviderAdapter {
  abstract name: string;
  abstract validateConnection(): boolean;
  abstract getProviderInfo(): Record<string, any>;
  abstract getResources(): ResourceInfo;
  abstract checkHealth(): boolean;
  abstract registerWorker(): WorkerInfo;
  abstract submitJob(job_id: string, config: Record<string, any>): string;
  abstract getJobStatus(job_id: string): string;
  terminateJob(job_id: string): boolean {
    return true;
  }
}
