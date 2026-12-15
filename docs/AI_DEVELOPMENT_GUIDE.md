# AI Development Team — Owner & AI Handoff Guide

This is the required entry point for the owner, Muse AI, Codex, or any other coding agent before making changes.

## Read these files first

1. `README.md` — repository overview and quick start.
2. `docs/AI_DEVELOPMENT_GUIDE.md` — this file; exact change/upload locations and safe workflow.
3. `project/BRIEF.md` — the owner's product requirements. Do not invent missing product details.
4. `docs/ARCHITECTURE.md` — system boundaries and execution model.
5. `developer-ai/agents/*.md` — role responsibilities.
6. `.github/workflows/ai-developer.yml` — actual triggers, secrets and validation.
7. `developer-ai/runner.mjs` and `developer-ai/core/retry-policy.mjs` — current implementation, not assumptions.

If these documents conflict with the live source code, inspect the code and report the mismatch before changing anything.

## Two separate systems — never mix them

- `developer-ai/` is the external AI development team. It plans, codes, tests, debugs, reviews, stores checkpoints and coordinates GitHub/Supabase.
- `software/` is the product being built. It currently contains only a minimal blank white-screen HTML starter at `software/index.html`.
- The AI developer team is not part of the product UI. Do not add agent chat panels, agent runtime code or developer controls inside `software/` unless the owner explicitly changes this architecture.

## Where to put new work

| Owner request / change | Correct location | Rule |
|---|---|---|
| New product feature, page, component, styling, client-side logic | `software/` | This is the only product-code write area allowed to the worker. |
| Product description, target users, requirements, priorities, visual direction | `project/BRIEF.md` | Owner-approved product scope goes here. |
| AI team role instructions | `developer-ai/agents/<ROLE>.md` | Change only when intentionally improving the development process. |
| Worker orchestration, Gemini calls, GitHub/Supabase task handling | `developer-ai/runner.mjs` | Infrastructure change; inspect and test carefully. |
| Retry limits, error fingerprints, quota backoff | `developer-ai/core/retry-policy.mjs` and its tests | Add regression tests for every policy change. |
| Supabase database schema | New SQL file under `developer-ai/migrations/` | Apply migration to the connected Supabase project; never put service keys in SQL or source. |
| GitHub Actions triggers, permissions, secrets mapping, validation | `.github/workflows/ai-developer.yml` | Infrastructure change; do not casually edit. |
| System architecture / handoff docs | `docs/` | Keep docs aligned with actual code. |

**Never upload product feature files into `developer-ai/`, `.github/`, or `project/`.** For a new product page, add it under `software/` (for example `software/settings/index.html`, `software/assets/`, or the structure chosen after inspecting the existing app). Do not assume a framework or build system that is not present.

## How to request a feature

1. Describe the user problem, desired behavior, page/flow, acceptance criteria and any constraints.
2. Put stable product requirements in `project/BRIEF.md` (or provide a one-time task through the Actions manual run).
3. Start a task from GitHub Actions → **AI Development Team** → **Run workflow** → enter the task description → run on the intended branch.
4. The worker stores the task in Supabase, plans one bounded step, writes only under `software/`, validates and saves a checkpoint.
5. Scheduled Actions runs attempt to resume due tasks every five minutes. GitHub schedules are best-effort, can be delayed or dropped under load, and are not a persistent 24/7 worker.
6. When the AI believes the task is complete, it must open a Pull Request. A human owner reviews and merges it. Do not bypass branch protection or merge unreviewed work.

For other AI tools (Muse AI, Codex, etc.), give them this repository URL and explicitly instruct them to read this guide plus the files listed above before acting. Ask them to make a plan first, preserve the two-system separation, edit only the relevant paths, run checks, and submit a PR. Do not paste secrets into their prompts.

## Current provider and GitHub configuration

Required GitHub Actions secrets:
- `GEMINI_API_KEY` — Gemini API key.
- `SUPABASE_URL` — URL of the Supabase project that contains `ai_development_tasks`.
- `SUPABASE_SECRET_KEY` — server-side Supabase secret key. Keep private; never expose it to frontend code, prompts, logs, commits or public issues.

The primary provider is Gemini. The worker now has a provider adapter for Gemini and OpenAI. OpenAI fallback is deliberately OFF by default to prevent unexpected API charges. To enable it, add `OPENAI_API_KEY` as a GitHub Actions secret and set the repository variable `AI_PROVIDER_FALLBACK` to `true`. Optional variables: `AI_PRIMARY_PROVIDER` (`gemini` or `openai`) and `OPENAI_MODEL` (default `gpt-4.1-mini`). The current Gemini model is selected by `GEMINI_MODEL` in the workflow. Fallback is attempted only for temporary availability, quota/rate-limit or network errors; invalid credentials and other permanent 4xx errors do not trigger paid fallback.

The worker uses the Supabase REST API to store prompts, status, plan, checkpoints, retry history and PR metadata. The task table is private; do not add public RLS policies for anonymous access.

## Safety and retry behavior

- The worker must only write under `software/`.
- Identical normalized errors are capped at three attempts; after that the task is blocked and an owner notification is created.
- Quota/rate-limit and temporary provider-availability errors pause separately with bounded backoff (15 minutes initial, up to 6 hours).
- A task has a 25-step ceiling.
- No secrets in source, prompts, frontend, logs or issue text.
- No public deployment is configured by this repository.
- The worker can use Gemini and an opt-in OpenAI fallback. OpenAI fallback is disabled by default to avoid unexpected costs.
- Scheduled polling is configured every five minutes, but it is still GitHub Actions rather than a continuously running service.
- AI validation is not a substitute for human review. A successful workflow does not prove every browser/device behavior.

## Database changes

The initial schema is documented in `developer-ai/migrations/202612160001_create_ai_development_tasks.sql`. The connected Supabase project has already had this migration applied and verified as part of the initial setup. For future schema changes:

1. Add a new, forward-only migration file with a unique timestamp/name.
2. Inspect current live schema and migration history first.
3. Prefer additive changes; never drop/overwrite user data without explicit approval.
4. Apply the migration to the intended Supabase project.
5. Verify the resulting columns, indexes and RLS behavior.
6. Update this guide and architecture docs if the workflow changes.

## Current verified baseline (2026-12-16)

- Supabase project connection works from GitHub Actions; task persistence was exercised.
- `public.ai_development_tasks` exists with RLS enabled.
- The live Gemini planner call succeeded and correctly requested owner input rather than inventing a product.
- A temporary Gemini 503 was observed; bounded pause/backoff handling was added and covered by a regression test.
- GitHub Actions validation for the AI worker, retry tests and blank software starter passed on the verification branch.
- The product remains a blank white screen. No product feature has been built yet.
- The initial Gemini/Supabase verification changes were merged into `main` in PR #5.
- The optional multi-provider adapter and five-minute resume polling are proposed separately; check the latest PR before assuming they are in `main`.

## Handoff template for any future AI

"Before editing, read `README.md`, `docs/AI_DEVELOPMENT_GUIDE.md`, `project/BRIEF.md`, `docs/ARCHITECTURE.md`, the relevant agent role files and the live workflow/worker code. Confirm the task belongs to the product (`software/`) or the development infrastructure (`developer-ai/`). Do not mix them. Inspect existing files first; do not guess paths or frameworks. Make a small plan, change only necessary files, preserve secrets, run the repository's actual checks, report what passed/failed/not tested, and submit a Pull Request. Do not merge or deploy automatically."
