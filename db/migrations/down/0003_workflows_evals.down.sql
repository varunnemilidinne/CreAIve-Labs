-- Rollback 0003. Drops durable workflow and evaluation tables.
drop function if exists public.wf_lease_next(text, int, text[]);
drop table if exists public.ai_eval_results, public.ai_eval_runs, public.ai_eval_cases, public.ai_eval_datasets,
  public.wf_verifications, public.wf_steps, public.wf_runs;
delete from public.schema_migrations where version = '0003';
