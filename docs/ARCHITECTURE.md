# Architecture

## System separation
- `developer-ai/` is the external AI development team. It is not part of the product UI.
- `software/` is the product being built. The current entry point is `software/index.html`, a deliberately blank white-screen starter.
- `project/BRIEF.md` contains owner-approved product requirements.
- `docs/AI_DEVELOPMENT_GUIDE.md` is the handoff and file-placement map for humans and other AI tools.

## Execution
GitHub Actions runs validation on relevant pushes and pull requests. A manual workflow run accepts an owner task; scheduled runs look for due tasks to resume. The worker stores tasks in the private Supabase `ai_development_tasks` table, checks out a dedicated task branch, asks Gemini for a bounded plan/step, and writes only under `software/`. Successful steps are committed to the task branch and checkpoints are persisted in Supabase.

## Roles
Planner, Coder, Debugger, Tester and Reviewer have separate role contracts in `developer-ai/agents/`. In this first implementation they are orchestration responsibilities performed using one Gemini provider, not five independent models.

## Retry and stop policy
- Identical normalized errors are capped at three attempts.
- Retries carry forward the previous error so a materially different correction can be attempted.
- Quota, rate-limit and temporary provider availability errors (including HTTP 503) pause separately using provider retry hints or bounded backoff.
- After the ordinary error limit, the task is blocked, its checkpoint remains in Supabase, and a GitHub issue notification mentions the owner.
- A 25-step ceiling prevents an unbounded task from running forever.

## Completion and approvals
After local checks, a final Reviewer model pass examines the actual diff. If approved, the worker opens a Pull Request and records the task as awaiting review. A human owner must review and merge each change. No automatic merge or public deployment is performed.

## Private task storage
Task prompts, plans, checkpoints, retry history and task state live in the private Supabase table `ai_development_tasks`. The Supabase secret key is runtime-only and must never enter model prompts, source code, frontend files, logs or GitHub issues. The initial schema is in `developer-ai/migrations/202612160001_create_ai_development_tasks.sql`.

## Security and operational limits
- Product writes are limited to `software/`.
- No secrets in source, logs, task prompts or frontend code.
- The task table has RLS enabled and no public client policy.
- GitHub Actions schedules are best-effort, not exact timers or a 24/7 worker.
- Gemini is the only model provider in this first version.
- Validation does not prove all browser/device behavior; human review remains required.
