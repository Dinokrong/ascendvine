-- Review mode (Anki-style spaced repetition) in the Question Bank.
-- Apply after supabase/question-bank.sql.
--
-- One row per member per question they have reviewed. The browser works out
-- the next review date (js/fsrs.js) and saves it here. Each member can only
-- see and change their own rows.
--
-- Beta: only Admins can use Review mode for now. To open it to every approved
-- member, change public.is_any_admin() to public.is_approved_user() in the
-- three policies below and re-run this file.
create table if not exists public.question_progress (
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  question_id integer not null references public.question_bank(id) on delete cascade,
  state smallint not null default 0 check (state between 0 and 3),
  stability real not null default 0 check (stability >= 0 and stability < 100000),
  difficulty real not null default 0 check (difficulty between 0 and 10),
  due timestamptz not null default now(),
  last_review timestamptz,
  reps integer not null default 0 check (reps >= 0),
  lapses integer not null default 0 check (lapses >= 0),
  first_review timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

create index if not exists question_progress_due on public.question_progress (user_id, due);

alter table public.question_progress enable row level security;

drop policy if exists "Read own progress" on public.question_progress;
create policy "Read own progress" on public.question_progress
for select to authenticated
using (user_id = auth.uid() and public.is_any_admin());

drop policy if exists "Add own progress" on public.question_progress;
create policy "Add own progress" on public.question_progress
for insert to authenticated
with check (user_id = auth.uid() and public.is_any_admin());

drop policy if exists "Update own progress" on public.question_progress;
create policy "Update own progress" on public.question_progress
for update to authenticated
using (user_id = auth.uid() and public.is_any_admin())
with check (user_id = auth.uid() and public.is_any_admin());

drop policy if exists "Reset own progress" on public.question_progress;
create policy "Reset own progress" on public.question_progress
for delete to authenticated
using (user_id = auth.uid());

revoke all on public.question_progress from anon, authenticated;
grant select, insert, delete on public.question_progress to authenticated;
-- Every column can be updated except first_review, which the database sets once
-- (used to count how many new cards someone started today).
grant update (user_id, question_id, state, stability, difficulty, due, last_review, reps, lapses, updated_at)
  on public.question_progress to authenticated;
