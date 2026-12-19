-- Repeat questions between members.
-- Apply after supabase/question-sightings.sql.
--
-- 1. The person who adds a question counts as one of its interviews, so a
--    question reported by A (added) and B (tagged) shows "2 member interviews".
-- 2. Admins can merge two copies of the same question (keep one, move the
--    other's firms and interview tags onto it) or mark a pair "not duplicates".

-- 1. Count the original report as an interview.
create or replace function public.submit_question(
  question text,
  answer text,
  topic text,
  difficulty text,
  type text,
  firm text,
  details text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_firm text := nullif(trim(coalesce(firm, '')), '');
  new_id integer;
begin
  if not public.is_approved_user() then
    raise exception 'Only approved members can add questions';
  end if;

  if length(trim(coalesce(question, ''))) < 10 then
    raise exception 'Write out the full question';
  end if;

  if length(question) > 4000 or length(coalesce(answer, '')) > 8000 or length(coalesce(details, '')) > 300 then
    raise exception 'That question, answer, or note is too long';
  end if;

  if length(trim(coalesce(topic, ''))) = 0 or length(trim(topic)) > 60 then
    raise exception 'Choose a topic (60 characters or fewer)';
  end if;

  if length(coalesce(clean_firm, '')) > 60 then
    raise exception 'Firm names must be 60 characters or fewer';
  end if;

  if difficulty not in ('Basic', 'Advanced') then
    raise exception 'Choose Basic or Advanced';
  end if;

  if type not in ('technical', 'behavioral') then
    raise exception 'Choose Technical or Behavioral';
  end if;

  if (
    select count(*) from public.question_bank
    where submitted_by = auth.uid() and created_at > now() - interval '1 hour'
  ) >= 50 then
    raise exception 'You have added a lot of questions in the last hour. Please try again later';
  end if;

  insert into public.question_bank (question, answer, topic, difficulty, type, firms, source, submitted_by)
  values (
    trim(question),
    trim(coalesce(answer, '')),
    public.question_bank_topic(topic),
    difficulty,
    type,
    case when clean_firm is null then '{}' else array[public.question_bank_firm(clean_firm)] end,
    nullif(trim(coalesce(details, '')), ''),
    auth.uid()
  )
  returning id into new_id;

  -- The person who added it was asked it in an interview too: count that.
  if clean_firm is not null or nullif(trim(coalesce(details, '')), '') is not null then
    insert into public.question_sightings (question_id, reported_by, firm, details)
    select new_id, auth.uid(), bank.firms[1], nullif(trim(coalesce(details, '')), '')
    from public.question_bank bank where bank.id = new_id;
  end if;

  return new_id;
end;
$$;

-- Existing member-added questions: add their original report as an interview once.
insert into public.question_sightings (question_id, reported_by, firm, details, created_at)
select bank.id, bank.submitted_by, nullif(bank.firms[1], ''), nullif(trim(coalesce(bank.source, '')), ''), bank.created_at
from public.question_bank bank
where bank.submitted_by is not null
  and (nullif(bank.firms[1], '') is not null or nullif(trim(coalesce(bank.source, '')), '') is not null)
  and length(coalesce(bank.firms[1], '')) <= 60
  and length(coalesce(bank.source, '')) <= 300
  and not exists (
    select 1 from public.question_sightings s
    where s.question_id = bank.id and s.reported_by = bank.submitted_by
  );

-- 2. Merging duplicates.
alter table public.question_bank
  add column if not exists merged_into integer references public.question_bank(id) on delete set null;

create table if not exists public.question_duplicate_dismissals (
  question_a integer not null references public.question_bank(id) on delete cascade,
  question_b integer not null references public.question_bank(id) on delete cascade,
  dismissed_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (question_a, question_b),
  check (question_a < question_b)
);

alter table public.question_duplicate_dismissals enable row level security;
revoke all on public.question_duplicate_dismissals from anon, authenticated;
grant select on public.question_duplicate_dismissals to authenticated;

drop policy if exists "Admins read dismissals" on public.question_duplicate_dismissals;
create policy "Admins read dismissals" on public.question_duplicate_dismissals
for select to authenticated
using (public.is_any_admin());

create or replace function public.admin_dismiss_duplicate(first_question integer, second_question integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_any_admin() then
    raise exception 'Only Admins can do this';
  end if;
  if first_question = second_question then
    raise exception 'Pick two different questions';
  end if;
  insert into public.question_duplicate_dismissals (question_a, question_b, dismissed_by)
  values (least(first_question, second_question), greatest(first_question, second_question), auth.uid())
  on conflict do nothing;
end;
$$;

create or replace function public.admin_merge_questions(keep_question integer, remove_question integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed public.question_bank;
begin
  if not public.is_any_admin() then
    raise exception 'Only Admins can do this';
  end if;
  if keep_question = remove_question then
    raise exception 'Pick two different questions';
  end if;
  if not exists (select 1 from public.question_bank where id = keep_question and active) then
    raise exception 'The question to keep is no longer in the Question Bank';
  end if;
  select * into removed from public.question_bank where id = remove_question and active;
  if not found then
    raise exception 'The duplicate is no longer in the Question Bank';
  end if;

  -- Move the interview tags.
  update public.question_sightings set question_id = keep_question where question_id = remove_question;

  -- Add the duplicate's firms (same spelling rules, no repeats).
  update public.question_bank bank
  set firms = bank.firms || coalesce((
        select array_agg(f order by f)
        from unnest(removed.firms) f
        where f is not null and f <> ''
          and not exists (select 1 from unnest(bank.firms) k where lower(k) = lower(f))
      ), '{}'),
      updated_at = now(),
      updated_by = auth.uid()
  where bank.id = keep_question;

  -- Hide the duplicate and remember where it went.
  update public.question_bank
  set active = false, merged_into = keep_question, updated_at = now(), updated_by = auth.uid()
  where id = remove_question;

  -- Close its open reports (the kept card is the one people will see).
  update public.question_reports
  set status = 'fixed', resolved_at = now(), resolved_by = auth.uid()
  where question_id = remove_question and status = 'open';
end;
$$;

revoke all on function public.admin_dismiss_duplicate(integer, integer) from public;
revoke all on function public.admin_merge_questions(integer, integer) from public;
grant execute on function public.admin_dismiss_duplicate(integer, integer) to authenticated;
grant execute on function public.admin_merge_questions(integer, integer) to authenticated;
