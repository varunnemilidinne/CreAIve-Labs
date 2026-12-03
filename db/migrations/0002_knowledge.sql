-- 0002 Knowledge engine: sources (provenance), claims (atomic facts with
-- status and confidence), claim evidence, retrievable documents, trade
-- profiles, business configurations, and the hybrid search function.

set search_path = public, extensions;

create table if not exists public.kb_sources (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('OWNER', 'OFFICIAL_BUSINESS', 'GOVERNMENT', 'REGULATOR', 'TRADE_ASSOCIATION', 'COMPETITOR', 'DIRECTORY', 'DOCUMENT', 'BLOG', 'INTERNAL', 'OTHER')),
  url text,
  title text,
  publisher text,
  retrieved_at timestamptz not null default now(),
  published_at timestamptz,
  content_hash text not null,
  raw_content_location text,
  normalized_text_location text,
  normalized_excerpt text,
  freshness_score numeric not null default 1,
  tenant_id uuid,
  trade text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create unique index if not exists kb_sources_hash on public.kb_sources (content_hash, coalesce(url, ''));
create index if not exists kb_sources_scope on public.kb_sources (trade, tenant_id);

create table if not exists public.kb_claims (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid,
  customer_id text,
  trade text,
  subject_type text not null,
  subject_id text not null,
  predicate text not null,
  object_type text not null,
  object_value jsonb not null,
  statement text not null,
  scope text not null check (scope in ('OWNER', 'BUSINESS', 'CUSTOMER', 'TRADE', 'LOCATION', 'REGULATION', 'PRODUCT')),
  status text not null check (status in ('VERIFIED', 'OWNER_CONFIRMED', 'INFERRED', 'CONFLICTED', 'UNKNOWN', 'EXPIRED')),
  confidence numeric not null check (confidence between 0 and 1),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  last_verified timestamptz not null default now(),
  freshness_policy text not null default 'long' check (freshness_policy in ('volatile', 'periodic', 'long', 'event')),
  supersedes_claim_id uuid references public.kb_claims(id),
  version int not null default 1,
  fts tsvector generated always as (to_tsvector('english', statement || ' ' || predicate || ' ' || coalesce(object_value::text, ''))) stored,
  embedding vector(384),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists kb_claims_subject on public.kb_claims (subject_type, subject_id, predicate);
create index if not exists kb_claims_scope on public.kb_claims (scope, trade, tenant_id);
create index if not exists kb_claims_fts on public.kb_claims using gin (fts);
create index if not exists kb_claims_embedding on public.kb_claims using hnsw (embedding vector_cosine_ops);

create table if not exists public.kb_claim_sources (
  claim_id uuid not null references public.kb_claims(id) on delete cascade,
  source_id uuid not null references public.kb_sources(id) on delete cascade,
  evidence_text text not null,
  evidence_start int,
  evidence_end int,
  source_authority numeric not null check (source_authority between 0 and 1),
  directness numeric not null check (directness between 0 and 1),
  freshness numeric not null check (freshness between 0 and 1),
  confidence_contribution numeric not null check (confidence_contribution between 0 and 1),
  created_at timestamptz not null default now(),
  primary key (claim_id, source_id)
);

-- Retrievable text units: playbooks, product docs, trade profiles, approved
-- configuration examples, owner documents. Chunk-level.
create table if not exists public.kb_documents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid,
  trade text,
  doc_type text not null check (doc_type in ('playbook', 'product', 'trade_profile', 'config_example', 'owner_document', 'faq', 'research')),
  title text not null,
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  knowledge_version int not null default 1,
  source_id uuid references public.kb_sources(id),
  fts tsvector generated always as (to_tsvector('english', title || ' ' || content)) stored,
  embedding vector(384),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists kb_documents_scope on public.kb_documents (doc_type, trade, tenant_id);
create index if not exists kb_documents_fts on public.kb_documents using gin (fts);
create index if not exists kb_documents_embedding on public.kb_documents using hnsw (embedding vector_cosine_ops);

-- Versioned trade knowledge (never overwritten in place).
create table if not exists public.kb_trade_profiles (
  trade text not null,
  version int not null,
  status text not null default 'draft' check (status in ('draft', 'verified', 'deprecated')),
  profile jsonb not null,
  confidence numeric not null default 0,
  source_ids uuid[] not null default '{}',
  claim_ids uuid[] not null default '{}',
  created_by text,
  created_at timestamptz not null default now(),
  last_verified timestamptz,
  primary key (trade, version)
);

-- Versioned business configurations (the DSL). Published config is mirrored
-- to tenant_settings.dashboard_config by the provisioning workflow.
create table if not exists public.kb_business_configs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid,
  version int not null,
  schema_version text not null,
  config jsonb not null,
  status text not null default 'draft' check (status in ('draft', 'validated', 'requires_review', 'published', 'rejected', 'superseded')),
  validation jsonb,
  explanation jsonb,
  created_by text,
  trace_id text,
  workflow_id text,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  unique (tenant_id, version)
);

-- Hybrid retrieval over claims and documents in one call:
-- metadata scope -> lexical (FTS) + semantic (pgvector) -> reciprocal rank fusion.
-- Tenant rows are only returned for p_tenant; shared rows have tenant_id null.
create or replace function public.kb_hybrid_search(
  p_query text,
  p_embedding vector(384),
  p_tenant uuid,
  p_trade text,
  p_scopes text[],
  p_doc_types text[],
  p_k int default 20
) returns table (
  kind text, id uuid, title text, content text, scope text, status text,
  confidence numeric, trade text, tenant_id uuid,
  lexical_rank int, vector_rank int, fused numeric, vector_distance numeric
)
language sql stable security definer
set search_path = public, extensions
as $$
  with q as (select websearch_to_tsquery('english', coalesce(p_query, '')) as tsq),
  claim_pool as (
    select c.* from kb_claims c
    where (c.tenant_id is null or c.tenant_id = p_tenant)
      and (p_trade is null or c.trade is null or c.trade = p_trade)
      and (p_scopes is null or c.scope = any(p_scopes))
      and c.status <> 'EXPIRED'
      and (c.valid_until is null or c.valid_until > now())
  ),
  doc_pool as (
    select d.* from kb_documents d
    where (d.tenant_id is null or d.tenant_id = p_tenant)
      and (p_trade is null or d.trade is null or d.trade = p_trade)
      and (p_doc_types is null or d.doc_type = any(p_doc_types))
  ),
  lex as (
    select 'claim'::text as kind, c.id, row_number() over (order by ts_rank_cd(c.fts, q.tsq) desc) as r
    from claim_pool c, q where c.fts @@ q.tsq
    union all
    select 'document', d.id, row_number() over (order by ts_rank_cd(d.fts, q.tsq) desc)
    from doc_pool d, q where d.fts @@ q.tsq
  ),
  lex_top as (select * from lex where r <= p_k * 2),
  vec as (
    select 'claim'::text as kind, c.id, (c.embedding <=> p_embedding)::numeric as dist,
           row_number() over (order by c.embedding <=> p_embedding) as r
    from claim_pool c where p_embedding is not null and c.embedding is not null
    union all
    select 'document', d.id, (d.embedding <=> p_embedding)::numeric,
           row_number() over (order by d.embedding <=> p_embedding)
    from doc_pool d where p_embedding is not null and d.embedding is not null
  ),
  vec_top as (select * from vec where r <= p_k * 2),
  fused as (
    select coalesce(l.kind, v.kind) as kind, coalesce(l.id, v.id) as id,
           l.r::int as lexical_rank, v.r::int as vector_rank, v.dist as vector_distance,
           (coalesce(1.0 / (60 + l.r), 0) + coalesce(1.0 / (60 + v.r), 0))::numeric as fused
    from lex_top l full outer join vec_top v on l.kind = v.kind and l.id = v.id
  )
  select f.kind, f.id,
         coalesce(c.predicate, d.title) as title,
         coalesce(c.statement, d.content) as content,
         coalesce(c.scope, d.doc_type) as scope,
         c.status, c.confidence, coalesce(c.trade, d.trade), coalesce(c.tenant_id, d.tenant_id),
         f.lexical_rank, f.vector_rank, f.fused, f.vector_distance
  from fused f
  left join kb_claims c on f.kind = 'claim' and c.id = f.id
  left join kb_documents d on f.kind = 'document' and d.id = f.id
  order by f.fused desc
  limit p_k;
$$;

do $$
declare t text;
begin
  foreach t in array array['kb_sources','kb_claims','kb_claim_sources','kb_documents','kb_trade_profiles','kb_business_configs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on function public.kb_hybrid_search(text, vector, uuid, text, text[], text[], int) from public, anon, authenticated;
