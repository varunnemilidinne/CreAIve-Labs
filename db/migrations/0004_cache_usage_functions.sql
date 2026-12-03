-- 0004 Semantic cache lookup (L4) and platform-wide usage total for budgets.

set search_path = public, extensions;

create or replace function public.ai_semantic_lookup(
  p_tenant uuid, p_scope text, p_embedding vector(384), p_min_similarity numeric, p_knowledge_version int
) returns table (cache_key text, value jsonb, similarity numeric)
language sql stable security definer set search_path = public, extensions
as $$
  select c.cache_key, c.value, (1 - (c.embedding <=> p_embedding))::numeric as similarity
  from public.ai_cache c
  where c.layer = 'semantic' and c.tenant_id = p_tenant and c.scope = p_scope
    and c.knowledge_version = p_knowledge_version and c.expires_at > now() and c.embedding is not null
    and 1 - (c.embedding <=> p_embedding) >= p_min_similarity
  order by c.embedding <=> p_embedding
  limit 1;
$$;

create or replace function public.ai_usage_today_total()
returns table (tokens bigint, cost_usd numeric, requests bigint)
language sql stable security definer set search_path = public
as $$
  select coalesce(sum(input_tokens + output_tokens), 0)::bigint, coalesce(sum(cost_usd), 0), coalesce(sum(requests), 0)::bigint
  from public.ai_usage_daily where day = (now() at time zone 'utc')::date;
$$;

revoke all on function public.ai_semantic_lookup(uuid, text, vector, numeric, int) from public, anon, authenticated;
revoke all on function public.ai_usage_today_total() from public, anon, authenticated;
