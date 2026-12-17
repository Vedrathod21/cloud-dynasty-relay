# 🚀 Cloud Dynasty — Free-Tier Compute Relay

**Beyond Boundaries. Beyond Time.**  
*Built on Vision, United by Purpose, Defined by Infinity.*

---

## 📌 What is this project?

**Cloud Dynasty — Free-Tier Compute Relay** is a checkpoint-first, fault-tolerant compute orchestration and automatic job recovery system. It helps developers, AI researchers, and learners manage, monitor, and resume long-running AI generation, model training, fine-tuning, and data processing workloads across free-tier compute providers (such as Google Colab, Kaggle, Lightning AI, Hugging Face Spaces for app hosting, and Local fallback nodes) with minimal progress loss.

> **Engineering Principle:** True live GPU/RAM process migration across providers like Google Colab and Kaggle is not generally possible. Instead, this system achieves cross-provider resilience using **external persistent checkpoints, SHA-256 verification, environment reconstruction, and monotonic fencing leases**.

---

## 🎯 Problem Statement

Many users and developers running AI and compute workloads on free-tier platforms face recurring challenges such as:

- **Sudden Session Disconnects:** Free Colab and Kaggle runtimes disconnect after idle windows or hard session limits, wiping volatile GPU/CPU RAM.
- **Lost Generation & Training Progress:** Without frequent verified snapshots, multi-hour runs restart from zero when a worker drops.
- **Weekly & Daily Quota Exhaustion:** Single-provider quotas (e.g., Kaggle's 30 GPU-h/week limit) block long experiments unless jobs can resume on another compatible node.
- **Corrupted or Stale Checkpoints:** Partial writes during a crash or split-brain writes from stale workers can silently corrupt saved model states.
- **Terms-of-Service Risks:** Fragile keep-alive hacks or automation workarounds violate free-tier policies instead of using clean, compliant checkpoint sync.

---

## ✨ Features

- **19-State Transactional Job Lifecycle:** Tracks every workload from `CREATED` and `RUNNING` through `FAILURE_DETECTED`, `CHECKPOINT_VALIDATION`, `ENVIRONMENT_RESTORATION`, `RESUMING`, and `COMPLETED`.
- **SHA-256 Checkpoint Integrity & Tamper Rejection:** Every checkpoint stores deterministic JSON state, RNG seeds, optimizer/latent metadata, and environment packages; corrupted payloads are blocked and safely rolled back to the prior verified snapshot.
- **7 Universal Workload Adapters:** Supports LLM/Text Generation, AI Image Generation, AI Video Generation, PyTorch Model Training, LoRA Fine-Tuning, Python Script Execution, and Data Processing.
- **Multi-Provider Fleet & Policy Compliance Guard:** Models Google Colab, Kaggle, Lightning AI, Hugging Face Spaces (strictly `app_hosting` only), and Local PC fallback, enforcing VRAM guards and quota limits.
- **Hybrid Auto & Manual Approval Switching:** Supports automatic failover (`hybrid_auto`) or operator-reviewed recovery (`manual_approval`) with safe pause fallback.
- **Idempotency Keys & Monotonic Fencing Tokens:** Prevents duplicate job submissions and rejects stale writes after failover.
- **Interactive Relay Console & Audit Lab:** Includes a 12-step visual pipeline, live crash/tamper fault injection, `T01–T15` automated QA verification suite, and Markdown/HTML/JSON audit exports, plus a copyable Python notebook worker hook for external Drive/S3 checkpoint syncing.

---

## 🛠️ Tech Stack

- **Frontend & UI:** React 19, TypeScript 5.7, Tailwind CSS v4, Lucide React, Canvas Confetti
- **Build & Runtime:** Node.js 22+, Vite 6, `tsx` (for headless test verification)
- **State & Verification:** Pure TypeScript Orchestration Engine (`RelayOrchestrator`, `JobManager`, `CheckpointManager`, pure-TS SHA-256 validator)
- **Design System:** Cloud Dynasty Architecture (*Celestial Sovereignty* palette, `Cormorant Garamond`, `Instrument Serif`, `Manrope`, `Space Grotesk`, `IBM Plex Mono`)

---

## 📥 Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/Vedrathod21/cloud-dynasty-relay.git
   cd cloud-dynasty-relay
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Start the development server (Port 3000)**
   ```bash
   npm run dev
   ```

4. **Type-check & build for production**
   ```bash
   npm run lint
   npm run build
   ```

---

## 🚀 How to Use

1. **Run the Interactive Failover Demo:** Click **Run Failover Demo** in the top navigation bar to watch a 30-step LLM generation job start on simulated Google Colab, crash at step 17, roll back cleanly to the verified step-15 SHA-256 checkpoint, reconstruct the environment on Kaggle, and complete through step 30.
2. **Dispatch Custom Workloads:** Open the **Jobs** tab to select any of the 7 workload types, configure step counts, checkpoint intervals, minimum VRAM, idempotency keys, and `hybrid_auto` vs. `manual_approval` switching.
3. **Test Tamper Detection:** Open the **Checkpoints** tab, inspect any SHA-256 manifest, and click **Tamper** to inject payload corruption and verify automatic rollback protection.
4. **Simulate Provider Outages & Quotas:** Open **Fleet & Policy** to disconnect nodes or exhaust quotas and observe scheduler routing.
5. **Run Measured Scenarios & Connect Real Notebooks:** Open **Blueprint & Audit** to execute the 5-scenario lab, export reports (Markdown, HTML, JSON, or Print/PDF), or copy the **Colab / Kaggle External Vault Worker Hook** Python snippet to persist atomic SHA-256 checkpoints from your own notebook to Google Drive or S3.
6. **Verify QA Suite (`T01–T15`):** Open the **QA** tab or run the headless TypeScript verification suite:
   ```bash
   npx tsx -e "import { runAllTests } from './src/tests/runner'; runAllTests().then(r => console.log(r.filter(x => x.status === 'passed').length + '/' + r.length + ' passed'));"
   ```

---

## 🏗️ Project Architecture

The project follows a modular 4-plane architecture:

- **Input Layer (`Control & Intake Plane`):** `JobManager`, workload validation, idempotency deduplication, VRAM/policy pre-flight guards, and the React dashboard console (`src/App.tsx`).
- **Processing Layer (`Execution Plane`):** Provider adapter interface (`src/providers/adapters.ts`) covering Colab, Kaggle, Lightning AI, Hugging Face Spaces (`app_hosting` guard), and Local fallback workers, paired with progressive workload step runners (`src/workloads/progressive.ts`).
- **Logic Layer (`Orchestration & State Plane`):** `RelayOrchestrator` (`src/core/orchestrator.ts`), 19-state finite state machine (`src/core/state_machine.ts`), `CheckpointManager`, deterministic serializer, and pure-TS SHA-256 integrity validator (`src/checkpoint/`).
- **Output Layer (`Storage & Observability Plane`):** Atomic checkpoint vault with latest-pointer commits, `localStorage` + headless fallback persistence, live telemetry logs, checkpoint inspector modal, and downloadable audit reports (`src/components/BlueprintAuditLab.tsx`).

---

## 💡 Why use this project?

- **Realistic & Policy-Compliant Engineering:** Replaces impossible "live RAM migration" claims and brittle browser hacks with auditable, deterministic checkpoint recovery.
- **Zero-Trust State Integrity:** Validates every checkpoint digest before promotion or resume.
- **Built-In Fault Injection & QA:** Ships with 15 automated end-to-end recovery, concurrency, and quota tests so reliability can be verified directly in the browser or CLI.

---

## ❓ Frequently Asked Questions (FAQ)

### What is this project?
Cloud Dynasty — Free-Tier Compute Relay is an orchestration and recovery system designed to keep AI generation and training workloads resilient across intermittent free-tier compute sessions using verified external checkpoints.

### Is this project free?
Yes. It is an open-source project released under the MIT License for developers, researchers, and learners.

### How can I install it?
Clone the repository, run `npm install`, and start the app locally with `npm run dev` on port `3000`.

### Can developers contribute?
Yes! Contributions for new workload adapters, remote storage backends (S3/R2/Drive), tests, and UI enhancements are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md).

### Is it suitable for beginners?
Yes. The interactive dashboard visually demonstrates every pipeline stage, failure event, SHA-256 check, and failover step without requiring cloud GPU setup first.

👉 Read the full Q&A in [FAQ.md](./FAQ.md).

---

## 🤝 Contributing

Contributions are warmly welcomed! Please review [CONTRIBUTING.md](./CONTRIBUTING.md) for branch workflow, code conventions, and testing expectations before opening a Pull Request.

---

## 🐛 Issues and Feedback

Found a bug or unexpected recovery behavior? Open an issue using our structured bug report template at [.github/ISSUE_TEMPLATE/bug_report.md](./.github/ISSUE_TEMPLATE/bug_report.md).

---

## 📄 License

This project is licensed under the **MIT License**.

---

## ⭐ Support

If you find **Cloud Dynasty — Free-Tier Compute Relay** helpful:

- ⭐ Star the repository to support ongoing development.
- 🧑‍💻 Learn more about the author (**Rathod Ved Manishkumar**) and open-source mission in [AUTHOR/ABOUT.md](./AUTHOR/ABOUT.md).
- 🏷️ **Repository & Profile Keywords:** `fault-tolerant-computing` · `compute-relay` · `checkpoint-recovery` · `distributed-orchestration` · `colab-kaggle-failover` · `sha256-verification` · `ai-infrastructure` · `typescript` · `react` · `cloud-dynasty`
