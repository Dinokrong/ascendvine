-- Each member's saved (bookmarked) questions. Only they can see or change them.
create table if not exists public.question_bookmarks (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  question_id integer not null references public.question_bank(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
create index if not exists question_bookmarks_user_idx on public.question_bookmarks (user_id, created_at desc);
alter table public.question_bookmarks enable row level security;
revoke all on public.question_bookmarks from anon, authenticated;
grant select, insert, delete on public.question_bookmarks to authenticated;
drop policy if exists "Members read own bookmarks" on public.question_bookmarks;
drop policy if exists "Members add own bookmarks" on public.question_bookmarks;
drop policy if exists "Members remove own bookmarks" on public.question_bookmarks;
create policy "Members read own bookmarks" on public.question_bookmarks for select to authenticated using (user_id = auth.uid());
create policy "Members add own bookmarks" on public.question_bookmarks for insert to authenticated
  with check (user_id = auth.uid() and public.is_approved_user());
create policy "Members remove own bookmarks" on public.question_bookmarks for delete to authenticated using (user_id = auth.uid());

-- Members' own notes on each bookmark (My Bookmarks page).
alter table public.question_bookmarks add column if not exists note text not null default '';
alter table public.question_bookmarks drop constraint if exists question_bookmarks_note_len;
alter table public.question_bookmarks add constraint question_bookmarks_note_len check (char_length(note) <= 4000);
alter table public.question_bookmarks add column if not exists note_updated_at timestamptz;
grant update (note, note_updated_at) on public.question_bookmarks to authenticated;
drop policy if exists "Members edit own bookmark notes" on public.question_bookmarks;
create policy "Members edit own bookmark notes" on public.question_bookmarks for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
