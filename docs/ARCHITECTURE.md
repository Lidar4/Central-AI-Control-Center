# Architecture

## Separation
- `developer-ai/` is the external AI development team.
- `software/` is the product. The agent is not embedded in the product UI.

## Execution
The GitHub Actions worker accepts an owner task, stores it in private Supabase task storage, checks out a dedicated task branch and asks Gemini for one bounded step. It can only write files under `software/`. Each successful step is committed to the task branch and its checkpoint is saved in Supabase. Scheduled runs resume due tasks.

## Roles
Planner, Coder, Debugger, Tester and Reviewer have separate role contracts. The first implementation uses one Gemini provider; these roles are prompt/orchestration responsibilities, not five separate model instances.

## Retry and stop policy
- Identical normalized errors are capped at three attempts.
- Each retry includes the previous error so the model must choose a materially different correction.
- Quota/rate-limit errors do not consume the ordinary error budget. The task is paused using provider retry hints or bounded exponential backoff.
- Once the ordinary error limit is reached, the task is marked blocked, the checkpoint remains in Supabase, and a GitHub issue notification mentions the owner.
- A 25-step safety ceiling prevents an unbounded task from running forever.

## Private task storage
The task prompt, checkpoint and error history are stored in the Supabase table `ai_development_tasks`, not in public GitHub Issues. The service key is available only to the Actions worker and is never included in model prompts. Apply the SQL migration under `developer-ai/migrations/` before running the worker.

## Security and limitations
- Product writes are limited to `software/`.
- No public deployment or automatic merge.
- GitHub Actions schedules are best-effort, not exact timers or a 24/7 worker.
- The worker uses Gemini only for now; alternate providers are a later extension.
