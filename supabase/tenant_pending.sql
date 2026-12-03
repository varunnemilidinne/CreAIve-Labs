alter table tenants add column if not exists status text not null default 'pending';
alter table tenants add column if not exists description text;
alter table tenants add column if not exists needs_custom boolean not null default false;

create index if not exists tenants_status_idx on tenants(status);

-- Mark all existing tenants as active so nothing breaks
update tenants set status = 'active' where status = 'pending';
