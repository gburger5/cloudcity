# CloudCity

**The open-source SimCity for Cloud & AI Architectures.**

Static architecture diagrams are dead drawings. **CloudCity** turns your Cloud & Generative AI systems into a living 2.5D isometric simulation—watch real-time request streams, LLM token burn, TPM/RPM rate-limit throttling (429s), semantic cache hits, and cross-region failover unfold live at 60 FPS.

Import your real **Terraform (`.tf`)**, **AWS CDK (`.ts`/`.py`)**, or run the **100% local, read-only AWS Scanner CLI** to stress-test your actual architecture before committing spend.

---

## Key Features

- **Full 360° 3D WebGL City Engine (Three.js)** — Orbit, tilt, zoom, and trigger Cinematic 360° Auto-Orbit around bespoke sculpted 3D buildings (Edge CDN, API Gateway, AI Guardrails, Crystalline Semantic Caches, Multi-Agent Neural Spires, Vector DB Silos, Frontier LLM Monoliths, Failover Towers, and Audit Vaults) connected by elevated glowing 3D energy highways.
- **Real LLM Inference & Cloud Physics** — Models prefill (TTFT) vs. decode speed, prompt-cache discounts (up to 90% off input tokens), TPM/RPM quota exhaustion, 429 retry storms, and projected monthly Cloud + LLM unit economics.
- **One-Click Chaos & Optimization Deck**:
  - **10x Traffic Spike** & continuous load surge slider
  - **429 Quota Storm** (watch overloaded LLM monoliths catch fire & emit smoke)
  - **Kill `us-east-1`** (watch traffic dynamically reroute to cross-region failover)
  - **Prompt & Semantic Cache Boost** (watch monthly burn & P95 latency plummet live)
  - **Smart Model Router** (offload 65% of simple queries to fast/low-cost tiers)
- **Interactive Sandbox** — Drag buildings across the isometric grid, drop new services from the Build palette, wire live data roads, and click any building to swap models, quotas, or kill/revive it.
- **Real IaC & AWS Import / Export** — Paste Terraform HCL, AWS CDK, or CloudCity JSON directly in the browser, or export your optimized city back to Terraform.

---

## Quick Start

```bash
git clone https://github.com/gabeburger/cloudcity.git
cd cloudcity
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Scan Your Real AWS Account (100% Local & Read-Only)

CloudCity never uploads or touches your AWS credentials. The included CLI uses your local `aws` CLI profile to run strictly read-only `list`/`describe` calls and outputs `cloudcity.json`:

```bash
npm run scan -- --region us-east-1
```

Then click **Import TF / CDK / AWS** in the web app and paste `cloudcity.json` to simulate traffic, chaos, and What-If cost savings on your real stack.

---

## Tech Stack

- **React 19 + TypeScript + Vite + Tailwind CSS v4 + Three.js (WebGL)**
- **Custom High-DPI HTML5 Canvas 2.5D Isometric Renderer** (zero heavy diagramming dependencies)
- **Zero-dependency Node.js Read-Only AWS Scanner CLI**

---

## Roadmap

- [ ] Shareable live simulation URLs (URL-encoded state)
- [ ] Live OpenTelemetry / Bedrock CloudWatch trace replay
- [ ] Multi-cloud scanners (GCP Vertex + Azure OpenAI)
- [ ] GitHub Action PR bot for Terraform cost & bottleneck diffing

---

## License

MIT — built by [Gabriel Burger](https://www.linkedin.com/in/gabeburger/).
