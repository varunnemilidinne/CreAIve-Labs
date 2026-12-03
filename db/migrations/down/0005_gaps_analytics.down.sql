drop function if exists public.ai_span_stats(timestamptz, timestamptz, text);
drop function if exists public.ai_metrics_breakdown(timestamptz, timestamptz, text);
drop function if exists public.ai_metrics_timeseries(timestamptz, timestamptz, text, text, text, uuid);
drop table if exists public.ai_gap_requests;
delete from public.schema_migrations where version = '0005';
