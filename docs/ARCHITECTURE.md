# Architecture

## Two separate systems
- `developer-ai/` is the external AI development team.
- `software/` is the product being built. Agent code and controls are not embedded in the product UI.

## Roles
Planner, Coder, Debugger, Tester and Reviewer have separate role contracts. One AI provider is used initially; roles are orchestration responsibilities, not five independently running models.

## Retry and stop policy
- One normalized identical error: maximum three attempts.
- Each retry must use the prior error and attempted strategy to choose a different correction.
- Quota/rate-limit responses do not consume the ordinary error budget. Pause and retry after a bounded delay.
- After three same-error attempts, mark blocked, preserve checkpoint and notify through GitHub. Never loop indefinitely.
- Unknown quota reset times use bounded backoff; do not claim an exact reset.

## Security
- Product write boundary: `software/` only.
- Never send GitHub, Supabase or other secret values to a model.
- No secrets in source, logs, prompts or task records.
- No public deployment.
- Auto-merge is deferred until independent tests and review gates are reliable.

## Execution limitations
GitHub Actions schedules are best-effort, not exact timers or a 24/7 server. A paused task can resume only when a later runner starts and the provider accepts requests. Continuous execution needs a separately hosted worker and its own cost/uptime controls.
