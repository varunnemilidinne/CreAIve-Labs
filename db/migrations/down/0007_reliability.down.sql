alter table public.os_blueprints drop column if exists naics_code, drop column if exists classification;
drop function if exists public.voice_latency(timestamptz, text);
drop table if exists public.ai_decisions, public.voice_call_metrics, public.ai_trade_priors, public.ai_autonomy, public.ai_tenant_learning,
  public.ai_predictions, public.ai_replay_results, public.ai_replay_runs, public.ai_replay_cases;
