# Central AI Control Center

A GitHub-native AI development workspace. The AI development team and the product being built are separate systems.

## Start here
Read [the AI Development & Handoff Guide](docs/AI_DEVELOPMENT_GUIDE.md) before asking Muse AI, Codex, or another agent to change this repository. It explains the exact folders for product features vs development infrastructure, the workflow, secrets, database changes, and handoff rules.

## Repository layout
- `developer-ai/` — external AI development team: Planner, Coder, Debugger, Tester, Reviewer, worker, retry policy and Supabase migration.
- `software/` — actual product being built. Current starter: `software/index.html` (blank white screen).
- `project/BRIEF.md` — owner-approved product requirements and direction.
- `docs/ARCHITECTURE.md` — system design and boundaries.
- `docs/AI_DEVELOPMENT_GUIDE.md` — required map for future developers and AI tools.
- `.github/workflows/ai-developer.yml` — validation, manual task start and scheduled resume.

## How it works
1. The owner gives a task through GitHub Actions or the project brief.
2. The worker stores task state, plan, checkpoints and error history in the private Supabase table `ai_development_tasks`.
3. Gemini is the default provider. An OpenAI fallback is available but deliberately disabled until the owner adds `OPENAI_API_KEY` and sets `AI_PROVIDER_FALLBACK=true`.
4. The worker polls resumable tasks every five minutes through GitHub Actions. This is best-effort scheduling, not a continuously running 24/7 service. Product changes are restricted to `software/`.
5. Identical normalized errors stop after three attempts. Temporary quota/rate-limit/provider availability errors pause with bounded backoff.
6. Local checks and a final Reviewer pass run before a Pull Request is opened.
7. A human owner reviews and merges every AI change. The worker does not automatically merge or publicly deploy.

## Required GitHub Actions secrets
- `GEMINI_API_KEY`
- `OPENAI_API_KEY` (optional; only used if fallback is enabled)
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`

Never paste secret values into chat, prompts, source code, frontend files, logs or Git commits. The Supabase key is server-side only.

## Limits
Gemini is the default provider; OpenAI fallback is optional and disabled by default. Enable it only after accepting potential OpenAI API charges: add `OPENAI_API_KEY` as a secret and set the repository variable `AI_PROVIDER_FALLBACK` to `true`. GitHub Actions polls every five minutes on a best-effort basis; this is not an exact timer or a 24/7 worker. Each run is bounded; model usage may consume API quota or incur cost. The repository has no public deployment configured.

## Current product status
The product is intentionally still a blank white-screen starter. The owner must provide the product concept, target users, features and design direction in `project/BRIEF.md` before the team can build meaningful product functionality.
