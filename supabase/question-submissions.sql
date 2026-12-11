-- Members add questions to the Question Bank.
-- Apply after supabase/question-bank.sql.
--
-- New questions go live right away. Members can report a bad one, and an
-- Admin can edit or remove it on Admin → Question Reports.

alter table public.question_bank
  add column if not exists submitted_by uuid references public.profiles(id) on delete set null;

-- New questions are numbered after the imported ones (highest is 9334).
create sequence if not exists public.question_bank_id_seq start 10000 owned by public.question_bank.id;
alter table public.question_bank alter column id set default nextval('public.question_bank_id_seq');

-- Topic and firm names are matched to existing spellings ("dcf" -> "DCF").
create or replace function public.question_bank_topic(name text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select topic from public.question_bank where lower(topic) = lower(trim(name)) limit 1),
    trim(name)
  );
$$;

create or replace function public.question_bank_firm(name text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select firm from public.question_bank, unnest(firms) as firm where lower(firm) = lower(trim(name)) limit 1),
    trim(name)
  );
$$;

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
  ) >= 20 then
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

  return new_id;
end;
$$;

revoke all on function public.question_bank_topic(text) from public;
revoke all on function public.question_bank_firm(text) from public;
revoke all on function public.submit_question(text, text, text, text, text, text, text) from public;
grant execute on function public.submit_question(text, text, text, text, text, text, text) to authenticated;
