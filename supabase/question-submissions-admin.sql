-- Lets Admins see questions members added with "+ Add question":
-- who added it, when, and the details they gave. Shown on Admin → Question Reports.
-- Apply after supabase/question-submissions.sql.
create or replace function public.admin_get_submitted_questions()
returns table (
  question_id integer,
  question text,
  answer text,
  topic text,
  difficulty text,
  type text,
  firms text[],
  details text,
  active boolean,
  created_at timestamptz,
  submitter_name text,
  submitter_email text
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
    bank.difficulty,
    bank.type,
    bank.firms,
    bank.source,
    bank.active,
    bank.created_at,
    nullif(trim(coalesce(profile.first_name, '') || ' ' || coalesce(profile.last_name, '')), ''),
    profile.email
  from public.question_bank bank
  left join public.profiles profile on profile.id = bank.submitted_by
  where bank.submitted_by is not null
    and public.is_any_admin()
  order by bank.created_at desc
  limit 200;
$$;

revoke all on function public.admin_get_submitted_questions() from public;
grant execute on function public.admin_get_submitted_questions() to authenticated;
