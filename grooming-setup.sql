create table if not exists grooming_appointments (
  id uuid default gen_random_uuid() primary key,
  call_id text,
  customer_phone text,
  customer_name text,
  dog_name text,
  breed text,
  service_type text,
  requested_date text,
  requested_time text,
  notes text,
  status text default 'new',
  created_at timestamptz default now()
);

alter table grooming_appointments enable row level security;

create policy "allow all for authenticated" on grooming_appointments
  for all using (auth.role() = 'authenticated');
