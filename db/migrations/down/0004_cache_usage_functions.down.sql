drop function if exists public.ai_semantic_lookup(uuid, text, vector, numeric, int);
drop function if exists public.ai_usage_today_total();
delete from public.schema_migrations where version = '0004';
