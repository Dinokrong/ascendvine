-- "This question was asked in my interview too."
-- Apply after supabase/question-submissions.sql.
--
-- When a member goes to add a question that's already in the bank, they can
-- attach their interview to the existing question instead of adding a
-- duplicate. The firm is added to the question's "Reported at" firms, and the
-- card shows which interviews it came up in.
create table if not exists public.question_sightings (
  id bigint generated always as identity primary key,
  question_id integer not null references public.question_bank(id) on delete cascade,
  reported_by uuid references public.profiles(id) on delete set null default auth.uid(),
  firm text check (firm is null or length(firm) between 1 and 60),
  details text check (details is null or length(details) between 1 and 300),
  created_at timestamptz not null default now(),
  check (firm is not null or details is not null)
);

create index if not exists question_sightings_question on public.question_sightings (question_id);

alter table public.question_sightings enable row level security;

-- Approved members can see the firm and interview details (not who reported them).
revoke all on public.question_sightings from anon, authenticated;
grant select (id, question_id, firm, details, created_at) on public.question_sightings to authenticated;

drop policy if exists "Approved users read sightings" on public.question_sightings;
create policy "Approved users read sightings" on public.question_sightings
for select to authenticated
using (public.is_approved_user());

create or replace function public.add_question_sighting(target_question integer, firm text, details text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_firm text := nullif(trim(coalesce(firm, '')), '');
  clean_details text := nullif(trim(coalesce(details, '')), '');
  matched_firm text;
begin
  if not public.is_approved_user() then
    raise exception 'Only approved members can do this';
  end if;

  if not exists (select 1 from public.question_bank where id = target_question and active) then
    raise exception 'That question is no longer in the Question Bank';
  end if;

  if clean_firm is null and clean_details is null then
    raise exception 'Choose the firm or add interview details so others know where it was asked';
  end if;

  if length(coalesce(clean_firm, '')) > 60 or length(coalesce(clean_details, '')) > 300 then
    raise exception 'That firm name or note is too long';
  end if;

  if (
    select count(*) from public.question_sightings
    where reported_by = auth.uid() and created_at > now() - interval '1 hour'
  ) >= 20 then
    raise exception 'You have added a lot of interviews in the last hour. Please try again later';
  end if;

  matched_firm := case when clean_firm is null then null else public.question_bank_firm(clean_firm) end;

  if exists (
    select 1 from public.question_sightings s
    where s.question_id = target_question and s.reported_by = auth.uid()
      and lower(coalesce(s.firm, '')) = lower(coalesce(matched_firm, ''))
      and lower(coalesce(s.details, '')) = lower(coalesce(clean_details, ''))
  ) then
    raise exception 'You already added this interview to that question';
  end if;

  insert into public.question_sightings (question_id, reported_by, firm, details)
  values (target_question, auth.uid(), matched_firm, clean_details);

  if matched_firm is not null then
    update public.question_bank
    set firms = firms || matched_firm, updated_at = now()
    where id = target_question
      and not exists (select 1 from unnest(firms) f where lower(f) = lower(matched_firm));
  end if;
end;
$$;

revoke all on function public.add_question_sighting(integer, text, text) from public;
grant execute on function public.add_question_sighting(integer, text, text) to authenticated;
