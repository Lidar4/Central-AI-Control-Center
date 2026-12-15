# Architecture (first milestone)

## What exists
- A minimal static web application in app/.
- An owner-controlled product brief in project/BRIEF.md.
- A roadmap in project/ROADMAP.md.
- A manual GitHub Actions workflow.
- A bounded AI runner that reads the brief and current app files, asks Gemini (preferred) or OpenAI for one incremental change, validates the proposed paths, and opens a Pull Request.

## Safety boundaries
- The AI runner can only propose changes under app/.
- It cannot change its own workflow, instructions, or runner code.
- It does not receive Supabase credentials or other provider secrets.
- It never merges a Pull Request.
- If an AI development PR is already open, the next run skips to avoid piling up unreviewed changes.
- The workflow does not deploy a public website.
- Daily scheduling is disabled until model API usage costs are explicitly accepted.

## Current limitations
- This is one scheduled/manual PR-producing coding worker, not yet a continuously running multi-agent system.
- A human must review and merge each PR.
- The first useful product feature depends on the owner writing a concrete product description in project/BRIEF.md.
- Supabase task persistence, separate planner/reviewer agents, isolated test environments, an admin dashboard, and deployment automation are later milestones, not yet implemented.
