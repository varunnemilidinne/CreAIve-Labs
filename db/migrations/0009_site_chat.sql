-- 0009 Website chat (creaivelabs.com assistant "Reddy"): durable record of sessions, turns and tool outcomes.
-- Redis holds live session state; these tables are the source of truth for monitoring, leads and evals.
-- Service role only (RLS on, no policies). Visitor IPs are stored only as salted hashes.

set search_path = public, extensions;

create table if not exists public.site_chat_sessions (
  session_id   text primary key,
  ip_hash      text,
  first_page   text,
  user_agent   text,
  turns        int not null default 0,
  intents      text[] not null default '{}',
  trade        text,
  lead_id      uuid,
  demo_requested boolean not null default false,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists site_chat_sessions_recent on public.site_chat_sessions (last_seen_at desc);

create table if not exists public.site_chat_messages (
  id            uuid primary key default gen_random_uuid(),
  session_id    text not null references public.site_chat_sessions(session_id) on delete cascade,
  turn          int  not null default 0,
  role          text not null check (role in ('user', 'assistant')),
  content       text not null,
  page          text,
  intent        text,
  decision      text,            -- ANSWER | ASK_CLARIFICATION | ESCALATE | UNKNOWN
  outcome       text,            -- answered | fallback | blocked | rate_limited
  cta           text,            -- none | book_demo | signup | email
  sources       text[] not null default '{}',
  flags         text[] not null default '{}',
  tools         text[] not null default '{}',
  timings       jsonb not null default '{}'::jsonb,   -- per-stage ms
  latency_ms    int,
  ttft_ms       int,
  input_tokens  int,
  output_tokens int,
  cached_tokens int,
  cost_usd      numeric(10,6),
  model         text,
  prompt_version text,
  trace_id      text,
  feedback      smallint,        -- 1 helpful, -1 not helpful
  created_at    timestamptz not null default now()
);
create index if not exists site_chat_messages_session on public.site_chat_messages (session_id, created_at);
create index if not exists site_chat_messages_recent on public.site_chat_messages (created_at desc);

create table if not exists public.site_chat_tool_calls (
  id          uuid primary key default gen_random_uuid(),
  session_id  text not null,
  message_id  uuid,
  tool        text not null,
  args        jsonb not null default '{}'::jsonb,
  status      text not null,     -- ok | denied | invalid | needs_confirmation | error | duplicate
  result      jsonb,
  latency_ms  int,
  trace_id    text,
  created_at  timestamptz not null default now()
);
create index if not exists site_chat_tool_calls_recent on public.site_chat_tool_calls (created_at desc);

alter table public.site_chat_sessions enable row level security;
alter table public.site_chat_messages enable row level security;
alter table public.site_chat_tool_calls enable row level security;
