# Central AI Control Center

A GitHub-native AI development workspace with a strict separation between the development team and the product it builds.

## Layout
- `developer-ai/` — AI team roles and policies.
- `software/` — actual product (currently a blank white screen).
- `project/BRIEF.md` — owner product instructions.
- `.github/workflows/` — validation and bounded development runs.

## Intended workflow
The owner describes the product; the team plans small steps, codes, debugs, tests and reviews. Checkpoints must persist across GitHub Actions runs. The same normalized error is limited to three attempts. Quota/rate-limit errors pause separately and are retried later. Exhausted errors stop and notify the owner.

## Current status
Role contracts and a tested retry-policy module are included in this milestone. The persistent autonomous coding worker is not yet active. Do not treat roadmap items as implemented until code and tests exist.

## Limits
Gemini is the initial provider. Model calls may consume quota or paid API usage. GitHub Actions schedules are best-effort, not a 24/7 worker. No additional paid hosting or public deployment is configured.
