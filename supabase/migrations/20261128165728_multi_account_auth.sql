-- Keep every existing activity under its current profile; only new auth users get an empty profile.
alter table public.profiles add column if not exists display_name text;
alter table public.profiles add column if not exists username text;
alter table public.garmin_credentials add column if not exists api_key_encrypted text;

create unique index if not exists profiles_username_ci_unique
  on public.profiles (lower(username)) where username is not null;

create or replace function public.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, username)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')), ''),
    nullif(lower(trim(new.raw_user_meta_data ->> 'username')), '')
  )
  on conflict (id) do update set
    display_name = coalesce(public.profiles.display_name, excluded.display_name),
    username = coalesce(public.profiles.username, excluded.username);
  return new;
end;
$$;
revoke all on function public.create_profile_for_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.create_profile_for_auth_user();

-- Repair any auth accounts that predate the automatic profile trigger.
insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','activities','activity_laps','activity_records','daily_health','daily_training_load',
    'races','training_plans','planned_workouts','workout_recommendations','coach_conversations',
    'coach_messages','sync_logs','performance_estimates','race_results','garmin_credentials'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

drop policy if exists own_profile on public.profiles;
drop policy if exists own_activities on public.activities;
drop policy if exists own_health on public.daily_health;
drop policy if exists own_load on public.daily_training_load;
drop policy if exists own_races on public.races;
drop policy if exists own_sync on public.sync_logs;
drop policy if exists own_est on public.performance_estimates;

create policy profile_read_self on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy activities_read_self on public.activities for select to authenticated using (user_id = (select auth.uid()));
create policy health_read_self on public.daily_health for select to authenticated using (user_id = (select auth.uid()));
create policy load_read_self on public.daily_training_load for select to authenticated using (user_id = (select auth.uid()));
create policy races_read_self on public.races for select to authenticated using (user_id = (select auth.uid()));
create policy sync_read_self on public.sync_logs for select to authenticated using (user_id = (select auth.uid()));
create policy estimates_read_self on public.performance_estimates for select to authenticated using (user_id = (select auth.uid()));
create policy results_read_self on public.race_results for select to authenticated using (user_id = (select auth.uid()));
create policy plans_read_self on public.training_plans for select to authenticated using (user_id = (select auth.uid()));
create policy recommendations_read_self on public.workout_recommendations for select to authenticated using (user_id = (select auth.uid()));
create policy laps_read_self on public.activity_laps for select to authenticated
  using (exists (select 1 from public.activities a where a.id = activity_id and a.user_id = (select auth.uid())));
create policy records_read_self on public.activity_records for select to authenticated
  using (exists (select 1 from public.activities a where a.id = activity_id and a.user_id = (select auth.uid())));
create policy workouts_read_self on public.planned_workouts for select to authenticated
  using (exists (select 1 from public.training_plans p where p.id = plan_id and p.user_id = (select auth.uid())));
create policy conversations_read_self on public.coach_conversations for select to authenticated using (user_id = (select auth.uid()));
create policy messages_read_self on public.coach_messages for select to authenticated
  using (exists (select 1 from public.coach_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())));

revoke all on public.garmin_credentials from anon, authenticated;
grant select on public.profiles, public.activities, public.activity_laps, public.activity_records,
  public.daily_health, public.daily_training_load, public.races, public.training_plans,
  public.planned_workouts, public.workout_recommendations, public.coach_conversations,
  public.coach_messages, public.sync_logs, public.performance_estimates, public.race_results
  to authenticated;

