-- (Dec 2026) AIG Resources bookshelf (beta, admins only). Applied via migration "resource_library".
-- Files stay in Google Drive; this table only lists names, folders and Drive IDs. Rows are NOT in this public repo.
create table if not exists public.resource_library (
  drive_id text primary key,
  shelf text not null,            -- pitches | midterms | weekly | templates (folder on the shelf)
  shelf_order integer not null,
  semester_order integer not null default 0,
  semester text not null,
  grp text,                       -- e.g. the week, for weekly market updates
  title text not null,
  ext text,
  file_date date,
  created_at timestamptz not null default now()
);
alter table public.resource_library enable row level security;
revoke all on public.resource_library from anon, authenticated;
grant select on public.resource_library to authenticated;
create policy "Admins can see the resource library" on public.resource_library
  for select to authenticated using (public.is_any_admin());
