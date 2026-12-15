# Central AI Control Center

A GitHub-native AI development workspace. The AI development team and the software product are separate systems in one repository.

## Layout
- `developer-ai/` — AI team roles, bounded coding worker, retry policy and private task-storage migration.
- `software/` — the product being built (currently a blank white screen).
- `project/BRIEF.md` — the owner's product instructions.
- `.github/workflows/ai-developer.yml` — validation, manual task start and scheduled resume.

## How it works
1. Owner gives the team an instruction through GitHub Actions.
2. The worker stores the task and checkpoints privately in Supabase.
3. Each run performs one small coding step and writes only under `software/`.
4. The same normalized error is limited to three attempts. Quota/rate-limit errors pause separately.
5. A final Reviewer pass and local validation run before the worker opens a PR and attempts an automatic squash merge.
6. If the retry limit is exhausted, work stops and a GitHub notification mentions the owner. If GitHub branch protection blocks auto-merge, a manual-merge notification is created.

## One-time setup
Run `developer-ai/migrations/202612160001_create_ai_development_tasks.sql` in the Supabase SQL Editor. The worker expects Actions secrets `GEMINI_API_KEY`, `SUPABASE_URL` and `SUPABASE_SECRET_KEY`. Never paste secret values into chat or commit them.

## Limits
One Gemini provider is used initially. Each Actions run performs one bounded development step; the schedule is every 15 minutes on a best-effort basis, not a 24/7 worker. Model calls may consume quota or paid API usage. No public deployment is configured.
