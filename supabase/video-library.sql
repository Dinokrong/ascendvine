-- (Dec 2026) Video Library (beta, admins only). Applied via migration "video_library".
-- Videos and files stay in Google Drive; this table only lists their names, lesson numbers and Drive IDs.
-- The rows themselves are NOT in this public repo (they were loaded straight into the database).
create table if not exists public.video_library (
  drive_id text primary key,
  course text not null default 'Avine Foundation Modeling',
  module_no integer not null,
  module text not null,
  kind text not null check (kind in ('video', 'file')),
  lesson_no integer,          -- files with a lesson number show under that lesson's video
  title text not null,
  ext text,
  grp text,                   -- e.g. 'Case study materials'
  created_at timestamptz not null default now()
);
alter table public.video_library enable row level security;
revoke all on public.video_library from anon, authenticated;
grant select on public.video_library to authenticated;
create policy "Admins can see the video library" on public.video_library
  for select to authenticated using (public.is_any_admin());
-- To open it to all members later, change the policy to: using (public.is_approved_user())
