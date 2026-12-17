-- Backup copies of Study Guide versions (no member access; restore with SQL if needed):
--   update public.study_guides g set html = h.html from public.study_guides_history h
--   where h.slug = g.slug and h.note = 'before coverage expansion (Dec 2026)';
create table if not exists public.study_guides_history (
  id bigint generated always as identity primary key,
  slug text not null, title text not null, html text not null,
  saved_at timestamptz not null default now(), note text
);
alter table public.study_guides_history enable row level security;
revoke all on public.study_guides_history from anon, authenticated;
