# Architecture

## Separation
- `developer-ai/` is the external AI development team.
- `software/` is the product. Agent code and controls are not embedded in the product UI.

## Execution
The GitHub Actions worker accepts an owner task, stores it in private Supabase task storage, checks out a dedicated task branch and asks Gemini for one bounded step. It writes only under `software/`. Each successful step is committed to the task branch and its checkpoint is saved in Supabase. Scheduled runs resume due tasks.

## Roles
Planner, Coder, Debugger, Tester and Reviewer have separate role contracts. The first implementation uses one Gemini provider; roles are orchestration responsibilities, not five independent models.

## Retry and stop policy
- Identical normalized errors are capped at three attempts.
- Each retry includes the previous error so the model can choose a materially different correction.
- Quota/rate-limit responses do not consume the ordinary error budget. The task pauses using provider retry hints or bounded backoff.
- After the error limit, the task is blocked, the checkpoint remains in Supabase, and a GitHub issue notification mentions the owner.
- A 25-step ceiling prevents an unbounded task from running forever.

## Completion and approvals
After local checks, a final Reviewer model pass examines the actual diff. If approved, the worker opens a PR and attempts a squash merge automatically, so the owner does not need to approve every normal code step. If repository branch protection or GitHub permissions prevent merging, the PR remains open and a GitHub notification is created. No public deployment is performed.

## Private task storage
Task prompts, checkpoints and error history live in the private Supabase table `ai_development_tasks`, not public GitHub Issues. The service key is runtime-only and never enters model prompts. Apply the SQL migration under `developer-ai/migrations/` before using the worker.

## Limits and security
- Product writes are limited to `software/`.
- No secrets in source, logs, task prompts or frontend code.
- GitHub Actions schedules are best-effort, not exact timers or a 24/7 worker.
- Gemini is the only model provider in this first version.
