-- Private, durable task storage for the AI development worker.
-- Apply once in the Supabase SQL Editor for the project configured in GitHub Actions secrets.
create table if not exists public.ai_development_tasks (
  id uuid primary key,
  prompt text not null,
  status text not null check (status in ('queued','running','paused_quota','blocked','awaiting_review','completed','failed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  step integer not null default 0 check (step >= 0),
  completed_steps jsonb not null default '[]'::jsonb,
  checkpoint text,
  plan jsonb,
  error_history jsonb not null default '{}'::jsonb,
  last_error text,
  last_error_fingerprint text,
  retry_at timestamptz,
  quota_waits integer not null default 0 check (quota_waits >= 0),
  branch text,
  pr_url text,
  notification_issue integer
);
alter table public.ai_development_tasks add column if not exists plan jsonb;
create index if not exists ai_development_tasks_due_idx
  on public.ai_development_tasks(status, retry_at, updated_at);
alter table public.ai_development_tasks enable row level security;
-- No anon/authenticated policies: only the server-side service/secret key can access this table.
