-- Question Bank in the database, plus member reports on questions.
-- Apply after supabase/schema.sql.
--
-- After applying, an Admin opens Admin → Question Reports and clicks
-- "Import questions" once. That copies questions.json into this table.
-- Until then the Question Bank keeps loading questions.js.

-- ---------------------------------------------------------------------------
-- Questions
-- ---------------------------------------------------------------------------
create table if not exists public.question_bank (
  id integer primary key,
  question text not null check (length(trim(question)) > 0),
  answer text not null default '',
  topic text not null,
  difficulty text not null default 'Basic' check (difficulty in ('Basic', 'Advanced')),
  type text not null default 'technical' check (type in ('technical', 'behavioral')),
  firms text[] not null default '{}',
  source text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

alter table public.question_bank enable row level security;

-- Approved members read active questions; Admins also see removed ones.
-- All changes go through the Admin functions below.
drop policy if exists "Approved users can read questions" on public.question_bank;
create policy "Approved users can read questions"
on public.question_bank for select
to authenticated
using (public.is_approved_user() and (active or public.is_any_admin()));

revoke insert, update, delete on public.question_bank from anon, authenticated;
grant select on public.question_bank to authenticated;

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------
create table if not exists public.question_reports (
  id uuid primary key default gen_random_uuid(),
  question_id integer not null references public.question_bank(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('wrong_answer', 'unclear', 'typo', 'duplicate', 'other')),
  details text check (length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'fixed', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null
);

-- One open report per member per question.
create unique index if not exists question_reports_one_open
on public.question_reports (question_id, reporter_id)
where status = 'open';

create index if not exists question_reports_open
on public.question_reports (status, created_at desc);

alter table public.question_reports enable row level security;

drop policy if exists "Members see their own reports; Admins see all" on public.question_reports;
create policy "Members see their own reports; Admins see all"
on public.question_reports for select
to authenticated
using (reporter_id = auth.uid() or public.is_any_admin());

revoke insert, update, delete on public.question_reports from anon, authenticated;
grant select on public.question_reports to authenticated;

-- ---------------------------------------------------------------------------
-- Member: report a question
-- ---------------------------------------------------------------------------
create or replace function public.report_question(target_question integer, reason text, details text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_details text := nullif(trim(coalesce(details, '')), '');
  new_id uuid;
begin
  if not public.is_approved_user() then
    raise exception 'Only approved members can report questions';
  end if;

  if reason not in ('wrong_answer', 'unclear', 'typo', 'duplicate', 'other') then
    raise exception 'Choose a reason for the report';
  end if;

  if reason = 'other' and clean_details is null then
    raise exception 'Please describe the problem';
  end if;

  if length(clean_details) > 1000 then
    raise exception 'Keep the description under 1,000 characters';
  end if;

  if not exists (select 1 from public.question_bank where id = target_question and active) then
    raise exception 'Question not found';
  end if;

  if (
    select count(*) from public.question_reports
    where reporter_id = auth.uid() and created_at > now() - interval '1 hour'
  ) >= 20 then
    raise exception 'You have sent a lot of reports in the last hour. Please try again later';
  end if;

  begin
    insert into public.question_reports (question_id, reporter_id, reason, details)
    values (target_question, auth.uid(), reason, clean_details)
    returning id into new_id;
  exception when unique_violation then
    raise exception 'You already reported this question. An Admin will review it';
  end;

  return new_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: import, edit, remove, review reports
-- ---------------------------------------------------------------------------

-- Adds questions from questions.json. Existing ids are left untouched, so
-- running it again never overwrites edits made on the site.
create or replace function public.admin_import_questions(rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  added integer;
begin
  if not public.is_any_admin() then
    raise exception 'Admin permission required';
  end if;

  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 1000 then
    raise exception 'Send at most 1,000 questions at a time';
  end if;

  insert into public.question_bank (id, question, answer, topic, difficulty, type, firms, source)
  select
    item.id,
    item.question,
    coalesce(item.answer, ''),
    coalesce(nullif(item.topic, ''), 'Uncategorized'),
    coalesce(item.difficulty, 'Basic'),
    coalesce(item.type, 'technical'),
    coalesce(item.firms, '{}'),
    nullif(item.reported, '')
  from jsonb_to_recordset(rows) as item(
    id integer, question text, answer text, topic text, difficulty text, type text, firms text[], reported text
  )
  on conflict (id) do nothing;

  get diagnostics added = row_count;
  return added;
end;
$$;

create or replace function public.admin_update_question(target_question integer, question text, answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_any_admin() then
    raise exception 'Admin permission required';
  end if;

  if length(trim(coalesce(question, ''))) = 0 then
    raise exception 'The question cannot be empty';
  end if;

  if length(question) > 4000 or length(coalesce(answer, '')) > 8000 then
    raise exception 'That question or answer is too long';
  end if;

  update public.question_bank
  set
    question = trim(admin_update_question.question),
    answer = trim(coalesce(admin_update_question.answer, '')),
    updated_at = now(),
    updated_by = auth.uid()
  where id = target_question;

  if not found then
    raise exception 'Question not found';
  end if;
end;
$$;

create or replace function public.admin_set_question_active(target_question integer, active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_any_admin() then
    raise exception 'Admin permission required';
  end if;

  update public.question_bank
  set active = admin_set_question_active.active, updated_at = now(), updated_by = auth.uid()
  where id = target_question;

  if not found then
    raise exception 'Question not found';
  end if;
end;
$$;

-- Closes every open report on a question as fixed or dismissed.
create or replace function public.admin_resolve_question_reports(target_question integer, status text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  closed integer;
begin
  if not public.is_any_admin() then
    raise exception 'Admin permission required';
  end if;

  if status not in ('fixed', 'dismissed') then
    raise exception 'Status must be fixed or dismissed';
  end if;

  update public.question_reports
  set status = admin_resolve_question_reports.status, resolved_at = now(), resolved_by = auth.uid()
  where question_id = target_question and question_reports.status = 'open';

  get diagnostics closed = row_count;
  return closed;
end;
$$;

-- Open reports grouped by question, most reported first.
create or replace function public.admin_get_question_reports()
returns table (
  question_id integer,
  question text,
  answer text,
  topic text,
  active boolean,
  report_count bigint,
  latest_at timestamptz,
  reports jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    bank.id,
    bank.question,
    bank.answer,
    bank.topic,
    bank.active,
    count(*)::bigint,
    max(report.created_at),
    jsonb_agg(jsonb_build_object(
      'reason', report.reason,
      'details', report.details,
      'reporter', trim(coalesce(profile.first_name, '') || ' ' || coalesce(profile.last_name, '')),
      'created_at', report.created_at
    ) order by report.created_at desc)
  from public.question_reports report
  join public.question_bank bank on bank.id = report.question_id
  left join public.profiles profile on profile.id = report.reporter_id
  where report.status = 'open'
    and public.is_any_admin()
  group by bank.id
  order by count(*) desc, max(report.created_at) desc;
$$;

revoke all on function public.report_question(integer, text, text) from public;
revoke all on function public.admin_import_questions(jsonb) from public;
revoke all on function public.admin_update_question(integer, text, text) from public;
revoke all on function public.admin_set_question_active(integer, boolean) from public;
revoke all on function public.admin_resolve_question_reports(integer, text) from public;
revoke all on function public.admin_get_question_reports() from public;
grant execute on function public.report_question(integer, text, text) to authenticated;
grant execute on function public.admin_import_questions(jsonb) to authenticated;
grant execute on function public.admin_update_question(integer, text, text) to authenticated;
grant execute on function public.admin_set_question_active(integer, boolean) to authenticated;
grant execute on function public.admin_resolve_question_reports(integer, text) to authenticated;
grant execute on function public.admin_get_question_reports() to authenticated;
