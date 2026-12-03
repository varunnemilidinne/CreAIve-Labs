-- 0008 Fixture isolation: test/demo businesses and their synthetic answers never become
-- verified trade or business knowledge, templates, priors or calibration data.

set search_path = public, extensions;

alter table public.tenants add column if not exists is_fixture boolean not null default false;
alter table public.ai_predictions add column if not exists fixture boolean not null default false;
create index if not exists ai_predictions_real on public.ai_predictions (task_type, created_at desc) where not fixture;
