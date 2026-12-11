-- "Contributed by AIG member" tag in the Question Bank.
-- Apply after supabase/question-submissions.sql.
--
-- True for questions members added with "+ Add question" (not imported ones).
-- Read it as a column without exposing who added it:
--   supabase.from('question_bank').select('id, ..., is_contributed')
create or replace function public.is_contributed(public.question_bank)
returns boolean
language sql
stable
set search_path = ''
as $$
  select $1.submitted_by is not null;
$$;

grant execute on function public.is_contributed(public.question_bank) to authenticated;
