# AI Development Team
This directory is the development team, not part of the product UI.

- developer-ai/: roles, policies and orchestration.
- software/: actual product.
- project/BRIEF.md: owner instructions.
- .github/workflows/: execution and validation.

One AI provider is enabled initially. Role prompts are separate contracts, not five independently running models. Identical normalized errors are capped at three attempts. Quota/rate-limit errors pause separately and retry later. Exhausted errors must stop and notify the owner. Checkpoints must survive ephemeral Actions runners. Never pass secret values to a model.