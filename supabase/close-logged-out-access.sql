-- Applied 2027-01-01: close logged-out access and speed up the stock price check.
-- Logged-out visitors may only call what the public Past Work page needs.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.prorettype = 'trigger'::regtype as is_trigger
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
      and p.proname not in ('past_work_public', 'pitch_dashboard_public', 'pitch_daily')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    -- Trigger functions are run by the database itself, never called directly.
    if f.is_trigger then execute format('revoke execute on function %s from authenticated', f.sig); end if;
  end loop;
end $$;

revoke all on public.stock_pitches, public.stock_prices, public.price_job, public.video_courses,
  public.group_leaders, public.question_reports, public.alumni_invites from anon;
revoke all on public.price_job from authenticated;

-- Check permission once per request instead of once per row.
alter policy "Seniors, presidents and admins read prices" on public.stock_prices
  to authenticated using ((select public.can_see_resources()));
alter policy "Seniors, presidents and admins read pitches" on public.stock_pitches
  to authenticated using ((select public.can_see_resources()));
