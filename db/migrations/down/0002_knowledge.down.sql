-- Rollback 0002. Drops the knowledge engine (claims, sources, documents, configs).
drop function if exists public.kb_hybrid_search(text, vector, uuid, text, text[], text[], int);
drop table if exists public.kb_business_configs, public.kb_trade_profiles, public.kb_documents,
  public.kb_claim_sources, public.kb_claims, public.kb_sources;
delete from public.schema_migrations where version = '0002';
