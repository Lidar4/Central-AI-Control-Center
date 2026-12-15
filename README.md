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
3. Gemini plans and performs one bounded step. Product changes are restricted to `software/`.
4. Identical normalized errors stop after three attempts. Temporary quota/rate-limit/provider availability errors pause with bounded backoff.
5. Local checks and a final Reviewer pass run before a Pull Request is opened.
6. A human owner reviews and merges every AI change. The worker does not automatically merge or publicly deploy.

## Required GitHub Actions secrets
- `GEMINI_API_KEY`
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`

Never paste secret values into chat, prompts, source code, frontend files, logs or Git commits. The Supabase key is server-side only.

## Limits
The first version uses Gemini only. GitHub Actions schedules are best-effort (configured every 15 minutes), not an exact timer or a 24/7 worker. Each run is bounded; model usage may consume API quota or incur cost. The repository has no public deployment configured.

## Current product status
The product is intentionally still a blank white-screen starter. The owner must provide the product concept, target users, features and design direction in `project/BRIEF.md` before the team can build meaningful product functionality.
