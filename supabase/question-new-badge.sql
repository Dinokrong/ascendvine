-- "New" badge in the Question Bank.
-- Apply after supabase/question-submissions.sql.
--
-- A question is new for 3 weeks after a member adds it with "+ Add question".
-- Imported questions never count as new. Read it as a column:
--   supabase.from('question_bank').select('id, ..., is_new')
create or replace function public.is_new(public.question_bank)
returns boolean
language sql
stable
set search_path = ''
as $$
  select $1.submitted_by is not null and $1.created_at > now() - interval '21 days';
$$;

grant execute on function public.is_new(public.question_bank) to authenticated;
