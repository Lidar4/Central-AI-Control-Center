# Central AI Control Center

A GitHub-native AI development workspace. It starts with a deliberately blank web application and a guarded AI coding runner.

## First milestone

- `app/index.html`: the blank white-screen software starter.
- `project/BRIEF.md`: write what the software should become, who it is for, required features, design quality, and priorities.
- `project/ROADMAP.md`: incremental development checklist.
- `agent/run.mjs`: asks Gemini (preferred) or OpenAI for one small change, checks the response, and creates a review branch and Pull Request.
- `.github/workflows/ai-developer.yml`: validates the project and offers a manual AI development run.

## Start

1. Review and merge the initial foundation Pull Request.
2. Edit `project/BRIEF.md` on the default branch with the full software requirements.
3. In GitHub, open **Actions → AI Development Team → Run workflow**.
4. Review the generated Pull Request. Test it, then merge only if you approve.

The workflow uses `GEMINI_API_KEY` first; if it is not configured, it uses `OPENAI_API_KEY`. These are read only as GitHub Actions secrets. The runner does not read or print their values.

## Safety

- The AI can propose source changes only under `app/`.
- It cannot edit its own workflow, agent code, brief, secrets, or repository settings.
- Every AI change is a Pull Request; automatic merging is disabled.
- An outstanding AI Pull Request blocks another AI cycle, preventing a pile-up of unreviewed changes.
- No public deployment is configured.
- Daily scheduling is not enabled yet because each run may consume paid model API quota. Enable it only after deciding an acceptable usage budget.

## Current limits

This is the fastest first version: one bounded AI coding worker, not yet a full multi-agent team. Planner/reviewer agents, task history and admin dashboard, persistent task storage, isolated test environments, and deployment automation are future milestones. The first AI coding cycle should wait until the owner fills in the product brief.
