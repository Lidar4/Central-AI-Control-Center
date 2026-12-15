# Central AI Control Center

A GitHub-native AI development workspace. The AI development team and the software product are separate systems in one repository.

## Layout
- `developer-ai/` — AI team roles, bounded coding worker, retry policy and task-storage migration.
- `software/` — the product being built (currently a blank white screen).
- `project/BRIEF.md` — the owner's product instructions.
- `.github/workflows/ai-developer.yml` — validation, manual task start and scheduled resume.

## Intended workflow
1. Owner gives the team an instruction through GitHub Actions or the product brief.
2. The worker stores the task and checkpoints privately in Supabase.
3. Each run performs one small coding step, writes only to `software/`, and saves progress.
4. The same normalized error is limited to three attempts. Quota/rate-limit errors pause separately.
5. After the retry limit, the task stops and creates a GitHub notification mentioning the owner.
6. On completion, the worker opens a Pull Request for the resulting software changes.

## One-time setup still required
Run `developer-ai/migrations/202612160001_create_ai_development_tasks.sql` in the Supabase SQL Editor for the project configured in GitHub Actions secrets. Confirm these repository Actions secrets exist: `GEMINI_API_KEY`, `SUPABASE_URL`, and `SUPABASE_SECRET_KEY`. Their values must never be pasted into chat or committed to source.

## Current limitations
The worker is single-provider (Gemini), one bounded step per Actions run, and scheduled every 15 minutes on a best-effort basis. It is not a 24/7 process. GitHub Actions may delay scheduled runs. Model calls can consume quota or paid API usage. No public deployment or automatic PR merge is configured.
