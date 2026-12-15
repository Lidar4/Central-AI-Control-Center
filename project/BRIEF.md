# Software Project Brief

## Current state
This repository starts with a deliberately minimal, white-screen web application in app/index.html.

## Product direction
The owner will describe the desired software, its audience, features, visual quality, and priorities in this file. Until a detailed product brief is supplied, do not invent a product domain or add speculative features.

## Development rules
- Work incrementally: propose one small, useful improvement per scheduled run.
- Preserve existing behavior unless the brief explicitly asks to change it.
- Prefer simple, responsive, accessible, dependency-free web features.
- Keep the application frontend in app/.
- Do not add backend services, databases, authentication, payment flows, analytics, or external paid services unless the owner explicitly requests them in this brief.
- Never put API keys, tokens, passwords, private URLs, or other secrets in source code.
- Do not change GitHub workflows, agent code, project instructions, or repository settings.
- Do not claim a feature is tested unless the workflow actually validates it.
- If requirements are too vague to make a safe, meaningful improvement, make no code changes and explain what clarification is needed.

## Approval
All AI changes must be submitted as a GitHub Pull Request. Never merge automatically. A human owner must review and merge each change.
