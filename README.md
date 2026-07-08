# GrowEasy CSV Importer

AI-powered CRM lead importer. Upload a CSV in any layout — Facebook lead exports, Google Ads
exports, real estate CRM exports, manually made spreadsheets — and it gets mapped into the
GrowEasy CRM schema by Gemini, without you specifying column mappings.

## Architecture

```
frontend/   Next.js 14 (App Router) — upload, preview, confirm, results UI
backend/    Node + Express — CSV parsing, batching, Gemini extraction
```

Flow: upload → parse CSV, cache rows, return preview (no AI yet) → user hits **Confirm Import**
→ backend batches rows (15/batch, 3 batches concurrently) → Gemini extracts + maps fields using
a strict JSON schema and enum allow-lists → results returned with imported/skipped counts.

## Why this approach

- **Column-name-agnostic mapping**: the system prompt tells the model to reason about header
  *semantics* and *cell values* together, not do literal string matching. Handles synonyms
  ("Contact", "WhatsApp Number" → phone), generic headers ("Field3"), and split name columns.
- **Structured output** (`responseSchema` on the Gemini call) forces valid JSON matching our
  shape instead of relying on prompt compliance alone.
- **Enum safety**: `crm_status` and `data_source` are constrained to the exact allowed values.
  The model is told to leave them blank rather than guess — validated again server-side as a
  second guard.
- **Batch resilience**: each batch retries up to 3x with exponential backoff. If a batch still
  fails, its rows are marked skipped (with a reason) rather than silently dropped, so counts
  always add up to the input.
- **Stateless-friendly**: uploaded rows are cached in-memory keyed by an uploadId with a 15-min
  TTL, so no DB is required and the app can scale horizontally without shared state issues (fine
  for this assignment's scope; swap for Redis if used behind multiple instances).

## Setup

### Backend
```bash
cd backend
cp .env.example .env   # add your GEMINI_API_KEY
npm install
npm run dev            # http://localhost:4000
```

### Frontend
```bash
cd frontend
echo "NEXT_PUBLIC_API_URL=http://localhost:4000" > .env.local
npm install
npm run dev             # http://localhost:3000
```

## Environment variables

**backend/.env**
```
GEMINI_API_KEY=your_key_here
PORT=4000
```

**frontend/.env.local**
```
NEXT_PUBLIC_API_URL=http://localhost:4000
```

## Deployment

- Frontend → Vercel (set `NEXT_PUBLIC_API_URL` to the deployed backend URL)
- Backend → Railway/Render (set `GEMINI_API_KEY`, expose port 4000; `Dockerfile` included)

## API

`POST /api/csv/preview` — multipart file upload. Parses CSV, returns `{ uploadId, columns,
rowCount, preview }`. No AI calls happen here.

`POST /api/csv/import` — body `{ uploadId }`. Runs AI extraction, returns
`{ totalImported, totalSkipped, imported, skipped }`.

## Known limitations / next steps

- In-memory upload cache means uploads don't survive a backend restart — fine for this
  assignment, would move to Redis or S3-backed temp storage for real production use.
- No streaming/incremental UI updates per-batch yet — results appear all at once. Adding an SSE
  endpoint for per-batch progress would be the next improvement for very large files.
