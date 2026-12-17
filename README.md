# Cloud Dynasty Free-Tier Relay System 🟡

**Beyond Boundaries. Beyond Time.**

> Advanced Master Universal Free-Tier Relay — Checkpoint-based recovery for interrupted AI / compute jobs across compatible free-tier providers.

**Brand:** Cloud Dynasty Intelligence  
**Version:** 0.1.0 (MVP — Verified Core)  
**Primary Goal:** Minimum generation loss via persistent, verified checkpoints + hybrid failover.

---

## What This MVP Delivers (Tested)

| Capability | Status |
|------------|--------|
| Provider-independent adapter interface | ✅ Implemented & tested |
| Local worker agent | ✅ Implemented & tested |
| Simulated Colab / Kaggle providers (for demo & tests) | ✅ Implemented |
| Checkpoint engine with integrity (SHA-256) | ✅ Implemented & tested |
| Atomic checkpoint commit + latest pointer | ✅ Implemented & tested |
| Job state machine + recovery workflow | ✅ Implemented & tested |
| Progressive workload (demo) with resume | ✅ Implemented & tested |
| Unit + recovery tests | ✅ Passing |
| CLI demo of interrupt → recover | ✅ Working |

## What This MVP Does *Not* Claim

- Live RAM/GPU process migration between Colab ↔ Kaggle (not generally possible).
- Fully automated unattended Colab/Kaggle session control without user action or permitted APIs.
- Zero loss of *uncheckpointed* work.
- Bypass of any provider free-tier terms, idle timeouts, or quotas.

Real-world usage of Colab/Kaggle still requires the user (or a permitted automation path) to start the worker notebook and point it at the shared checkpoint storage (e.g. Google Drive / object storage).

---

## Quick Start

```bash
# Install
pip install -e ".[dev]"

# Run unit + recovery tests
pytest -v

# Run interactive recovery demo
python -m scripts.demo_recovery
```

---

## Architecture (MVP Layers)

1. **Control Plane** — JobManager, state machine, failover coordinator  
2. **Execution Plane** — Provider adapters + worker agents  
3. **State Plane** — CheckpointManager, serializer, integrity validator  
4. **Storage Plane** — Local persistent storage (extensible to Drive / S3)

---

## Cloud Dynasty Branding

- Palette: Infinite Black `#030509`, Midnight Navy `#080F1D`, Dynasty Gold `#C8A96B`, Cosmic Blue `#315D91`, Nebula Violet `#6550A0`
- Tagline: *Beyond Boundaries. Beyond Time.*
- Philosophy: Eternal · Celestial · Sovereign · Intelligent

---

## License

MIT — Cloud Dynasty Intelligence
