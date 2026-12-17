# 🧑‍🔬 Frequently Asked Questions (FAQ) — Cloud Dynasty Free-Tier Compute Relay

---

## General Questions

### What is Cloud Dynasty — Free-Tier Compute Relay?
Cloud Dynasty — Free-Tier Compute Relay is a modular, fault-tolerant compute orchestration and checkpoint-based recovery system. It manages AI generation, model training, fine-tuning, and Python/data workloads so interrupted jobs can recover cleanly on another compatible compute node from the latest SHA-256 verified checkpoint.

### Why was this project created?
Free-tier cloud compute platforms like Google Colab, Kaggle, and Lightning AI impose session timeouts, sudden disconnects, and weekly GPU quotas. This project was created to demonstrate and implement a clean, policy-compliant architecture where progress is preserved in external storage and safely resumed instead of lost in volatile RAM.

### Who can use this project?
- **AI/ML Developers & Researchers** running long training or generation experiments across multiple compute providers.
- **Students & Independent Builders** working within free-tier GPU/CPU quotas.
- **Systems Engineers** studying transactional state machines, fencing tokens, idempotency, and SHA-256 checkpoint validation.

---

## Installation Questions

### How do I install this project?
1. Clone the repository:
   ```bash
   git clone https://github.com/Vedrathod21/cloud-dynasty-relay.git
   cd cloud-dynasty-relay
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Launch the local development server:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000` in your browser.

### What are the requirements?
- **Node.js:** v20 or v22+
- **Package Manager:** `npm` (or `bun`)
- **Modern Web Browser:** Chrome, Edge, Firefox, or Safari (for viewing the interactive relay console)
- **Optional (Remote Notebooks):** A user-initiated Google Colab or Kaggle notebook with external storage (e.g., Google Drive or S3) if using the exported Python worker hook.

---

## Technical Questions

### Which technologies are used?
- **Frontend & UI:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Core Orchestration:** Custom TypeScript 19-state finite state machine, `RelayOrchestrator`, `JobManager`, `CheckpointManager`, deterministic JSON serializer, and pure-TS SHA-256 validator
- **Testing & Verification:** 15-case automated suite (`T01–T15`) runnable in-browser or headlessly via `npx tsx`
- **Build Tooling:** Vite 6

### Can I modify the source code?
Yes. The codebase is modular and structured cleanly into `core/`, `checkpoint/`, `providers/`, `workloads/`, `tests/`, and `components/`. You can customize provider adapters, add storage backends, adjust checkpoint schemas, or extend UI views under the MIT License.

### Does it support APIs?
- **Browser Orchestrator Scope:** Out of the box, the in-browser dashboard uses deterministic worker adapters (`SimulatedColabProvider`, `SimulatedKaggleProvider`, `SimulatedLightningProvider`, `SimulatedHuggingFaceSpacesProvider`, and `LocalProvider`) so failover, crash recovery, and tampering can be tested safely with zero cloud credentials.
- **External Notebook Integration:** For real remote Colab/Kaggle sessions, the **Blueprint & Audit** view provides an **External Vault Worker Hook** (Python) that writes atomic SHA-256 checkpoints and `latest.json` pointers to Google Drive or S3-compatible object storage.
- **Does it perform live GPU RAM migration?** No. Live RAM/GPU process migration between Colab and Kaggle is not generally possible; recovery always works through persisted external checkpoints, integrity verification, and environment reconstruction.

---

## Contribution Questions

### How can I contribute?
1. Fork the repository and create a dedicated feature or fix branch.
2. Follow the guidelines in [CONTRIBUTING.md](./CONTRIBUTING.md).
3. Ensure `npm run lint`, `npm run build`, and the `T01–T15` verification suite pass before opening a Pull Request.

### How can I report bugs?
Please open a GitHub Issue using the template at [.github/ISSUE_TEMPLATE/bug_report.md](./.github/ISSUE_TEMPLATE/bug_report.md) with clear reproduction steps, expected vs. actual behavior, environment details, and any console or telemetry logs.

### Support
- Check the interactive **Blueprint & Audit** and **QA (T01–T15)** tabs in the application for diagnostic outputs and exportable reports.
- Reach out via GitHub Issues or connect with the author (**Rathod Ved Manishkumar**) using the links in [AUTHOR/ABOUT.md](./AUTHOR/ABOUT.md).
