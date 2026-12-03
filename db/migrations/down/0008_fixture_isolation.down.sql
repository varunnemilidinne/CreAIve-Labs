drop index if exists public.ai_predictions_real;
alter table public.ai_predictions drop column if exists fixture;
alter table public.tenants drop column if exists is_fixture;
