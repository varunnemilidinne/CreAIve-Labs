-- Rollback 0001. Drops AI runtime tables (traces, registries, caches, feedback).
drop function if exists public.ai_record_usage(uuid, bigint, bigint, bigint, numeric);
drop table if exists public.ai_outcomes, public.ai_feedback, public.ai_approvals, public.ai_idempotency,
  public.ai_tools, public.ai_cache, public.ai_spans, public.ai_traces, public.ai_usage_daily,
  public.ai_budgets, public.ai_feature_flags, public.ai_prompts, public.ai_models;
delete from public.schema_migrations where version = '0001';
