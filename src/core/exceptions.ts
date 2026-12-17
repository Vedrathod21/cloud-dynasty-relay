/**
 * Domain exceptions for Cloud Dynasty Free-Tier Relay.
 */

export class RelayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RelayError';
  }
}

export class CheckpointError extends RelayError {
  constructor(message: string) {
    super(message);
    this.name = 'CheckpointError';
  }
}

export class RecoveryError extends RelayError {
  constructor(message: string) {
    super(message);
    this.name = 'RecoveryError';
  }
}

export class ProviderError extends RelayError {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderError';
  }
}

export class DuplicateJobError extends RelayError {
  constructor(message: string) {
    super(message);
    this.name = 'DuplicateJobError';
  }
}

export class StaleWorkerError extends RelayError {
  constructor(message: string) {
    super(message);
    this.name = 'StaleWorkerError';
  }
}
