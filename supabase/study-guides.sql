-- Study Guide pages: the content lives here (not in the website files), readable only by approved members.
-- The topic-*.html pages are empty shells that load their content with js/study-guide.js.
create table if not exists public.study_guides (
  slug text primary key check (slug ~ '^[a-z0-9-]{1,60}$'),
  title text not null,
  html text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.study_guides enable row level security;
revoke all on public.study_guides from anon, authenticated;
grant select on public.study_guides to authenticated;
drop policy if exists "Approved members read study guides" on public.study_guides;
create policy "Approved members read study guides" on public.study_guides
  for select to authenticated using (public.is_approved_user());
