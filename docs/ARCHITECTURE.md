# Architecture (first milestone)

## What exists
- A minimal static web application in app/.
- A written owner-controlled product brief in project/BRIEF.md.
- A daily/manual GitHub Actions workflow.
- A small AI runner that reads the brief and current app files, asks Gemini (preferred) or OpenAI for one incremental change, validates the proposed file paths, and opens a Pull Request.

## Safety boundaries
- The AI runner can only propose changes under app/.
- It cannot change its own workflow, instructions, or runner code.
- It does not receive Supabase credentials or any provider secret other than the selected model API key.
- It never merges a Pull Request.
- If an AI development PR is already open, the next scheduled run skips to avoid piling up unreviewed changes.
- The workflow does not deploy a public website.

## Current limitations
- This is a scheduled PR-producing coding agent, not a continuously running multi-agent system.
- A human must review and merge each PR.
- The first useful product feature depends on the owner writing a concrete product description in project/BRIEF.md.
- Supabase task persistence, multi-agent roles, isolated test environments, and a web admin dashboard are later milestones, not yet implemented.
