# Software Project Brief

## Current state
This repository contains a deliberately minimal, white-screen web application at `software/index.html`. The product is separate from the external AI development team in `developer-ai/`.

## Product direction
The owner will describe the desired software, its audience, features, visual quality, and priorities in this file. Until a detailed product brief is supplied, do not invent a product domain or add speculative features.

## Development rules
- Work incrementally: one small, verifiable improvement per task/run.
- Preserve existing behavior unless the brief explicitly asks to change it.
- Prefer simple, responsive, accessible, lightweight web features.
- Keep product frontend files inside `software/`.
- Do not add backend services, databases, authentication, payment flows, analytics, or external paid services unless the owner explicitly requests them in this brief.
- Never put API keys, tokens, passwords, private URLs, or other secrets in source code.
- Do not change GitHub workflows, agent code, project instructions, or repository settings as part of ordinary product tasks.
- Do not claim a feature is tested unless the workflow actually validates it.
- If requirements are too vague to make a safe, meaningful improvement, make no code changes and explain what clarification is needed.

## Approval
All AI changes must be submitted as a GitHub Pull Request. Never merge automatically. A human owner must review and merge each change.
