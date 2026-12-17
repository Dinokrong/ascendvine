-- Admins can start a new semester from Admin → Members & Groups.
-- Optionally copies everyone's roles from another semester and makes the new one current.
-- The person creating it and the protected founding Admin are always Admins of the new semester.
create or replace function public.admin_create_semester(
  semester_name text,
  start_date date,
  end_date date,
  copy_roles_from uuid default null,
  make_current boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_name text := trim(coalesce(semester_name, ''));
  new_id uuid;
begin
  if not public.is_any_admin() then
    raise exception 'Only Admins can add a semester';
  end if;
  if length(clean_name) < 3 or length(clean_name) > 40 then
    raise exception 'Give the semester a name, like Fall 2027';
  end if;
  if start_date is null or end_date is null or end_date < start_date then
    raise exception 'The end date must be on or after the start date';
  end if;
  if exists (select 1 from public.semesters where lower(name) = lower(clean_name)) then
    raise exception 'A semester called % already exists', clean_name;
  end if;

  insert into public.semesters (name, starts_on, ends_on, is_active)
  values (clean_name, start_date, end_date, false)
  returning id into new_id;

  if copy_roles_from is not null then
    insert into public.semester_memberships (semester_id, user_id, role)
    select new_id, m.user_id, m.role
    from public.semester_memberships m
    where m.semester_id = copy_roles_from
    on conflict do nothing;
  end if;

  -- Never lock Admins out of the semester they just made.
  insert into public.semester_memberships (semester_id, user_id, role)
  values (new_id, auth.uid(), 'admin')
  on conflict (semester_id, user_id) do update set role = 'admin';
  insert into public.semester_memberships (semester_id, user_id, role)
  select new_id, p.id, 'admin' from public.profiles p
  where lower(p.email) = public.protected_admin_email()
  on conflict (semester_id, user_id) do update set role = 'admin';

  if make_current then
    update public.semesters set is_active = (id = new_id);
  end if;

  return new_id;
end;
$$;

revoke all on function public.admin_create_semester(text, date, date, uuid, boolean) from public, anon;
grant execute on function public.admin_create_semester(text, date, date, uuid, boolean) to authenticated;

-- Admin → Members & Groups → "Make current": the semester every page opens on by default.
create or replace function public.admin_set_current_semester(target_semester uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_any_admin() then raise exception 'Only Admins can change the current semester'; end if;
  if not exists (select 1 from public.semesters where id = target_semester) then raise exception 'That semester does not exist'; end if;
  update public.semesters set is_active = (id = target_semester) where is_active or id = target_semester;
end; $$;
revoke all on function public.admin_set_current_semester(uuid) from public, anon;
grant execute on function public.admin_set_current_semester(uuid) to authenticated;
