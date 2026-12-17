"""Domain exceptions for Cloud Dynasty Free-Tier Relay."""


class RelayError(Exception):
    """Base exception for the relay system."""


class CheckpointError(RelayError):
    """Checkpoint creation, validation or integrity failure."""


class RecoveryError(RelayError):
    """State restoration or resume failure."""


class ProviderError(RelayError):
    """Provider adapter or worker failure."""


class DuplicateJobError(RelayError):
    """Attempted duplicate side-effect execution."""
