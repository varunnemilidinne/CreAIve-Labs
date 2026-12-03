-- Run in Supabase SQL Editor

create table if not exists job_photos (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null,
  tenant_id   uuid references tenants(id) on delete cascade,
  uploaded_by uuid,
  type        text not null check (type in ('before','after')),
  url         text not null,
  created_at  timestamptz not null default now()
);

create index if not exists job_photos_job_id_idx on job_photos(job_id);

alter table job_photos enable row level security;

-- Anyone authenticated can read and insert (crew uploads, owner views)
create policy "Authenticated read" on job_photos for select using (auth.role() = 'authenticated');
create policy "Authenticated insert" on job_photos for insert with check (auth.role() = 'authenticated');
create policy "Authenticated delete" on job_photos for delete using (auth.role() = 'authenticated');
