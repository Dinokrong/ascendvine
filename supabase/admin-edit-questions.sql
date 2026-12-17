-- Admins edit member-added questions: wording, answer, topic, difficulty, type,
-- and each interview tag (firm + what the member wrote).

create or replace function public.admin_edit_question(
  target_question integer, question text, answer text, topic text, difficulty text, type text
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_any_admin() then raise exception 'Admin permission required'; end if;
  if length(trim(coalesce(question, ''))) < 10 then raise exception 'Write out the full question'; end if;
  if length(question) > 4000 or length(coalesce(answer, '')) > 8000 then raise exception 'That question or answer is too long'; end if;
  if length(trim(coalesce(topic, ''))) = 0 or length(trim(topic)) > 60 then raise exception 'Choose a topic (60 characters or fewer)'; end if;
  if difficulty not in ('Basic', 'Advanced') then raise exception 'Choose Basic or Advanced'; end if;
  if type not in ('technical', 'behavioral') then raise exception 'Choose Technical or Behavioral'; end if;
  update public.question_bank
  set question = trim(admin_edit_question.question),
      answer = trim(coalesce(admin_edit_question.answer, '')),
      answer_ai = question_bank.answer_ai and trim(coalesce(admin_edit_question.answer, '')) = question_bank.answer,
      topic = public.question_bank_topic(admin_edit_question.topic),
      difficulty = admin_edit_question.difficulty,
      type = admin_edit_question.type,
      updated_at = now(), updated_by = auth.uid()
  where id = target_question;
  if not found then raise exception 'Question not found'; end if;
end; $$;

-- Keeps the card's firm tags in step after an interview tag changes:
-- drops a firm no interview tag uses any more (only if it came from tags), adds new ones.
create or replace function public.question_bank_sync_firms(target_question integer, old_firm text)
returns void language sql security definer set search_path = '' as $$
  update public.question_bank bank
  set firms = (
    select coalesce(array_agg(distinct f order by f), '{}') from (
      select f from unnest(bank.firms) f
      where old_firm is null or lower(old_firm) <> lower(f)
         or exists (select 1 from public.question_sightings s where s.question_id = bank.id and lower(s.firm) = lower(old_firm))
      union
      select s.firm from public.question_sightings s where s.question_id = bank.id and s.firm is not null
    ) x)
  where bank.id = target_question;
$$;
revoke all on function public.question_bank_sync_firms(integer, text) from public, anon, authenticated;

create or replace function public.admin_update_sighting(target_sighting bigint, firm text, details text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  row_before public.question_sightings;
  clean_firm text := nullif(trim(coalesce(firm, '')), '');
  clean_details text := nullif(trim(coalesce(details, '')), '');
begin
  if not public.is_any_admin() then raise exception 'Admin permission required'; end if;
  if clean_firm is null and clean_details is null then raise exception 'Add a firm or interview details (or delete this tag)'; end if;
  if length(coalesce(clean_firm, '')) > 60 or length(coalesce(clean_details, '')) > 300 then raise exception 'Firm (60) or details (300) too long'; end if;
  select * into row_before from public.question_sightings where id = target_sighting;
  if not found then raise exception 'Interview tag not found'; end if;
  update public.question_sightings
  set firm = case when clean_firm is null then null else public.question_bank_firm(clean_firm) end,
      details = clean_details
  where id = target_sighting;
  -- The adder's own interview is also the card's "source" line.
  update public.question_bank set source = clean_details, updated_at = now(), updated_by = auth.uid()
  where id = row_before.question_id and submitted_by = row_before.reported_by
    and source is not distinct from row_before.details;
  perform public.question_bank_sync_firms(row_before.question_id, row_before.firm);
end; $$;

create or replace function public.admin_delete_sighting(target_sighting bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare row_before public.question_sightings;
begin
  if not public.is_any_admin() then raise exception 'Admin permission required'; end if;
  delete from public.question_sightings where id = target_sighting returning * into row_before;
  if not found then raise exception 'Interview tag not found'; end if;
  update public.question_bank set source = null, updated_at = now(), updated_by = auth.uid()
  where id = row_before.question_id and submitted_by = row_before.reported_by
    and source is not distinct from row_before.details;
  perform public.question_bank_sync_firms(row_before.question_id, row_before.firm);
end; $$;

create or replace function public.admin_add_sighting(target_question integer, firm text, details text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  clean_firm text := nullif(trim(coalesce(firm, '')), '');
  clean_details text := nullif(trim(coalesce(details, '')), '');
begin
  if not public.is_any_admin() then raise exception 'Admin permission required'; end if;
  if clean_firm is null and clean_details is null then raise exception 'Add a firm or interview details'; end if;
  if length(coalesce(clean_firm, '')) > 60 or length(coalesce(clean_details, '')) > 300 then raise exception 'Firm (60) or details (300) too long'; end if;
  if not exists (select 1 from public.question_bank where id = target_question) then raise exception 'Question not found'; end if;
  insert into public.question_sightings (question_id, reported_by, firm, details)
  values (target_question, auth.uid(), case when clean_firm is null then null else public.question_bank_firm(clean_firm) end, clean_details);
  perform public.question_bank_sync_firms(target_question, null);
end; $$;

revoke all on function public.admin_edit_question(integer, text, text, text, text, text) from public, anon;
revoke all on function public.admin_update_sighting(bigint, text, text) from public, anon;
revoke all on function public.admin_delete_sighting(bigint) from public, anon;
revoke all on function public.admin_add_sighting(integer, text, text) from public, anon;
grant execute on function public.admin_edit_question(integer, text, text, text, text, text) to authenticated;
grant execute on function public.admin_update_sighting(bigint, text, text) to authenticated;
grant execute on function public.admin_delete_sighting(bigint) to authenticated;
grant execute on function public.admin_add_sighting(integer, text, text) to authenticated;

-- Admin page reads interview tags (with who added them) through this, since members can't see reported_by.
create or replace function public.admin_get_sightings(target_questions integer[])
returns table(id bigint, question_id integer, firm text, details text, created_at timestamptz, reporter_name text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.question_id, s.firm, s.details, s.created_at,
    coalesce(nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email)
  from public.question_sightings s
  left join public.profiles p on p.id = s.reported_by
  where s.question_id = any(target_questions) and public.is_any_admin()
  order by s.created_at;
$$;
revoke all on function public.admin_get_sightings(integer[]) from public, anon;
grant execute on function public.admin_get_sightings(integer[]) to authenticated;
