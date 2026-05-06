# Mosadad AI Recovery — AI Claim Triage

AI-powered insurance recovery validation for UAE inter-insurer motor recoveries. Built to the Mosadad National Recovery brief (4 use cases: AI Recovery File Builder, Visual Damage Intelligence, Evidence Readiness Checker, Recovery Priority Engine).

This is a **standalone Next.js 15 + React 19 + Tailwind v4** app. The CCTV surveillance product (Vision Guardian) lives in a sibling directory and is unrelated.

## What's inside

| Path | Purpose |
|------|---------|
| `app/` | Next.js App Router routes — overview (`/`), queue (`/queue`), claim detail (`/claims/[claimId]`), 4-step wizard (`/upload`) |
| `components/document-analyser/` | Confidence badges, source links, document pills, extracted-field rows, damage overlay, readiness gauge, priority-score bar, audit-trail entry, wizard stepper |
| `components/ui/` | shadcn primitives (button, input, label, tabs, progress) |
| `components/app-shell.tsx` | Sidebar + topbar + EN/AR language switcher |
| `lib/types.ts` | Claim, ExtractedField, DamageImage, ReadinessIssue, etc. |
| `lib/mock-data.ts` | 3 sample claims (CL-001 / CL-002 / CL-003) for the overview, queue, and claim-detail pages |
| `lib/api.ts` | Client for the FastAPI backend (Step 1 / Step 2 / Step 3 endpoints) |
| `lib/i18n.tsx` | Bilingual EN + AR strings, `useI18n()` hook, RTL handling |
| `document_analyser_api.py` | FastAPI backend — OpenAI vision + structured-outputs pipeline |
| `requirements.txt` | Python deps for the backend |
| `.env.example` | Template; copy to `.env` and fill in `OPENAI_API_KEY` |

Test data (sample claim PDFs) lives at the repo root in `../test_data/` and is shared with no other project.

## Run it

You need both the Next.js frontend **and** the Python backend running. The frontend gracefully falls back to mock data if the backend is down, so you can demo the UI without the API.

### Frontend

```bash
npm install
npm run dev          # http://localhost:3000
```

### Backend (optional, but required for live AI)

```bash
# 1. Set your OpenAI key once:
cp .env.example .env
# then edit .env and replace sk-proj-... with a real key

# 2. Install Python deps (use a venv if you prefer):
pip install -r requirements.txt --break-system-packages

# 3. Run the API:
uvicorn document_analyser_api:app --port 8001 --reload
```

The frontend calls `http://localhost:8001` by default. To point at a different host, set `NEXT_PUBLIC_DA_API_URL` in `.env`.

## Test data

The `test_data/` folder at the repo root contains:

- `claim-1-bundle.pdf` … `claim-4-bundle.pdf` — synthetic 6-8 page bundles (police report + Mulkiya + invoice + policy)
- `individual/` — single-document PDFs for fine-grained testing
- `edge-cases/` — bilingual / mismatched / corrupted samples
- `claim-1-images/` — generated damage photos for Step 2 cross-reference

Use them with the wizard at `/upload`.

## Pipeline (per the brief)

1. **Step 1 — File Builder** (`/upload`, step 1) — Upload PDFs → OpenAI classifies each doc (police report / Mulkiya / invoice / policy) → extracts critical fields with per-field confidence + page source → HiTL inline edits. Critical fields target ≥95% accuracy; high-accuracy fields ≥85%.
2. **Step 2 — Visual Damage** (`/upload`, step 2) — Upload damage photos → OpenAI vision identifies make/model, panels, severity → cross-references against Step 1's invoice line items (catches over-claiming).
3. **Step 3 — Readiness Check** (`/upload`, step 3) — Deterministic rule engine (no AI) over Step 1 + Step 2 outputs. Returns score 0-100, blockers (must-fix), warnings (should-fix), full audit trace.
4. **Step 4 — Priority Engine** (`/upload`, step 4) — Composite recovery score with 6 weighted dimensions (amount, age, evidence readiness, SLA risk, counterparty delay, dispute confidence).

The 4 brief failure modes the pipeline guards against: kind misclassification, bilingual mishandling, party misattribution (claimant vs. at-fault), VIN OCR errors.

## Notes for the demo

- **Default model** is `gpt-4o-mini` (cheap, ~$0.005/claim). Switch to `gpt-4o` in `.env` for production-grade VIN OCR + bbox accuracy (~$0.04/claim).
- The wizard's **"Copy JSON"** button copies the raw OpenAI extraction so you can score per-field accuracy against ground truth.
- Click **EN ↔ عربي** in the topbar to flip the entire UI to right-to-left Arabic.
- HiTL field edits persist to `localStorage` and surface on the claim's **Audit** tab.
