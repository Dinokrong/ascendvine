-- "AI-generated answer" tag in the Question Bank.
-- Apply after supabase/question-duplicates.sql.
--
-- Answers written with AI generate (Add question, or Paste an interview with
-- "Write answers with AI") are marked so the card can say so and ask members
-- to report mistakes. The mark goes away when an Admin edits the answer.
alter table public.question_bank add column if not exists answer_ai boolean not null default false;

-- submit_question gets an optional 8th argument; drop the 7-argument version so
-- calls aren't ambiguous.
drop function if exists public.submit_question(text, text, text, text, text, text, text);

create or replace function public.submit_question(
  question text,
  answer text,
  topic text,
  difficulty text,
  type text,
  firm text,
  details text,
  answer_is_ai boolean default false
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

  insert into public.question_bank (question, answer, topic, difficulty, type, firms, source, submitted_by, answer_ai)
  values (
    trim(question),
    trim(coalesce(answer, '')),
    public.question_bank_topic(topic),
    difficulty,
    type,
    case when clean_firm is null then '{}' else array[public.question_bank_firm(clean_firm)] end,
    nullif(trim(coalesce(details, '')), ''),
    auth.uid(),
    coalesce(answer_is_ai, false) and length(trim(coalesce(answer, ''))) > 0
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
    -- An Admin saving the answer counts as a person checking it.
    answer_ai = question_bank.answer_ai and trim(coalesce(admin_update_question.answer, '')) = question_bank.answer,
    updated_at = now(),
    updated_by = auth.uid()
  where id = target_question;

  if not found then
    raise exception 'Question not found';
  end if;
end;
$$;

revoke all on function public.submit_question(text, text, text, text, text, text, text, boolean) from public;
grant execute on function public.submit_question(text, text, text, text, text, text, text, boolean) to authenticated;
