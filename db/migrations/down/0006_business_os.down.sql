drop table if exists public.os_events;
drop table if exists public.os_records;
drop table if exists public.os_blueprints;
delete from storage.buckets where id = 'os-files';
