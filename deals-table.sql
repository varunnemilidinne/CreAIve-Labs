create table if not exists deals (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  company text,
  email text,
  phone text,
  stage text default 'New Lead',
  value numeric default 0,
  notes text,
  next_follow_up date,
  created_at timestamp with time zone default timezone('utc', now())
);

alter table deals enable row level security;

create policy "Admin can manage all deals"
  on deals for all
  using (
    exists (
      select 1 from profiles
      where profiles.id = auth.uid()
      and profiles.role = 'admin'
    )
  );
