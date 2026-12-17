-- Speed: run the login check once per request instead of once per row (same rules as before).
alter policy "Approved users can read questions" on public.question_bank
  using ((select public.is_approved_user()) and (active or (select public.is_any_admin())));
alter policy "Approved users read sightings" on public.question_sightings
  using ((select public.is_approved_user()));
alter policy "Approved members read study guides" on public.study_guides
  using ((select public.is_approved_user()));
alter policy "Admins read dismissals" on public.question_duplicate_dismissals
  using ((select public.is_any_admin()));
alter policy "Read own progress" on public.question_progress
  using (user_id = (select auth.uid()) and (select public.is_any_admin()));
alter policy "Update own progress" on public.question_progress
  using (user_id = (select auth.uid()) and (select public.is_any_admin()))
  with check (user_id = (select auth.uid()) and (select public.is_any_admin()));
