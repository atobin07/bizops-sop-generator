# BizOps AI · SOP Generator

Describe a business process in plain language — get a complete, professional
**Standard Operating Procedure**: purpose, scope, **roles & responsibilities**,
prerequisites, **numbered steps** (with owners), **edge cases**, and **success
metrics**. Powered by the Anthropic Claude API.

Part of the **BizOps** suite (dashboards + AI operator tools).

## How it works

- **Frontend** — a self-contained static page (`index.html` + `assets/`). No build step.
- **Backend** — a single Vercel serverless function, `api/generate.ts`, that calls
  Claude (`claude-opus-4-8`) with **structured outputs**, so the response is always
  valid, typed JSON the UI renders. Adaptive thinking is on; the call streams
  internally and returns once complete.

### Demo mode
A **"See sample"** button renders a polished example SOP instantly (no API call),
and any live-call failure **gracefully falls back** to that sample — so the demo
never shows an error. The real **Generate SOP** button runs a genuine Claude call.
The rendered SOP supports **Copy as text** and **Print / Save PDF**.

The API key lives only on the server (Vercel env var) — never exposed to the browser.
Process descriptions are sent per-request and are **not stored**.

## Deploy to Vercel

1. Import this repo in Vercel (**Add New → Project → Import Git Repository**). No
   build settings needed.
2. Add an environment variable:

   | Name | Value |
   |------|-------|
   | `ANTHROPIC_API_KEY` | your key from https://console.anthropic.com/ |

3. Deploy. The sample mode works even before the key is set.

## Run locally

```bash
npm install
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env
npx vercel dev
```

## API

`POST /api/generate` — body `{ "description": "…", "processName": "…", "team": "…" }` →
`{ "result": { title, purpose, scope, roles[{role,responsibility}], prerequisites[],
steps[{title,detail,owner}], edge_cases[{situation,handling}], success_metrics[], notes },
"usage": {…}, "model": "claude-opus-4-8" }`

> AI-generated draft. Review roles, steps & edge cases before rollout.
