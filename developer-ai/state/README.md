# Durable task state

The worker stores task prompts and checkpoints in the private Supabase table `public.ai_development_tasks`. The SQL migration is in `developer-ai/migrations/`.

Stored fields include task ID, owner instruction, status, current step, completed steps, checkpoint, error history, last error fingerprint, retry time, task branch, PR URL and notification issue ID.

The GitHub repository is public, so task prompts and checkpoints must not be stored in public issue bodies, source files, logs or pull-request descriptions. Only a generic blocked-task notification is created on GitHub. The Supabase service key is runtime-only and must never be sent to the model or frontend.
