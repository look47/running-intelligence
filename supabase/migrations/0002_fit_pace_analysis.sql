alter table activities add column if not exists detail_status text not null default 'pending';
alter table activities add column if not exists detail_error text;
alter table activities add column if not exists activity_name text;
alter table activity_laps add column if not exists start_offset_s integer;
alter table activity_laps add column if not exists end_offset_s integer;
alter table activity_laps add column if not exists intensity text;
alter table activity_records add column if not exists distance_m numeric;
alter table activity_records add column if not exists is_recovery boolean not null default false;

create or replace function pace_analysis(p_user_id uuid, p_min_pace_s integer, p_max_pace_s integer)
returns jsonb
language sql
stable
set search_path = public
as $$
with runs as (
  select id, garmin_activity_id, start_time, activity_name, sport, distance_m, duration_s, detail_status, detail_error
  from activities
  where user_id = p_user_id and (sport is null or sport ilike '%run%')
), ordered as (
  select r.activity_id, r.t_offset_s, r.distance_m, r.speed_mps, r.is_recovery,
    lag(r.t_offset_s) over (partition by r.activity_id order by r.t_offset_s) as prev_t,
    lag(r.distance_m) over (partition by r.activity_id order by r.t_offset_s) as prev_distance,
    avg(r.speed_mps) over (partition by r.activity_id order by r.t_offset_s rows between 2 preceding and 2 following) as smooth_speed
  from activity_records r join runs a on a.id = r.activity_id
  where r.speed_mps is not null and r.speed_mps > 0
), segments as (
  select activity_id,
    greatest(0, distance_m - prev_distance) as distance_m,
    (t_offset_s - prev_t)::numeric as duration_s
  from ordered
  where prev_t is not null and t_offset_s > prev_t and t_offset_s - prev_t <= 5
    and prev_distance is not null and distance_m > prev_distance
    and not is_recovery
    and smooth_speed between (1000.0 / p_max_pace_s) and (1000.0 / p_min_pace_s)
), totals as (
  select activity_id, sum(distance_m) as distance_m, sum(duration_s) as duration_s
  from segments group by activity_id
), activity_results as (
  select a.*, coalesce(t.distance_m, 0) as in_band_m, coalesce(t.duration_s, 0) as in_band_s,
    coalesce(c.samples, 0) as sample_count,
    case when a.distance_m > 0 then coalesce(t.distance_m, 0) / a.distance_m * 100 else 0 end as percentage
  from runs a
  left join totals t on t.activity_id = a.id
  left join (select activity_id, count(*) as samples from activity_records group by activity_id) c on c.activity_id = a.id
), monthly as (
  select to_char(date_trunc('month', start_time at time zone 'Europe/Rome'), 'YYYY-MM') as month,
    sum(in_band_m) / 1000.0 as km
  from activity_results group by date_trunc('month', start_time at time zone 'Europe/Rome')
), summary as (
  select count(*) as activities,
    count(*) filter (where detail_status = 'done' and sample_count > 0) as analyzed,
    min(start_time) as first_date, max(start_time) as last_date,
    coalesce(sum(in_band_m), 0) / 1000.0 as total_km,
    count(*) filter (where detail_status = 'pending') as pending,
    count(*) filter (where detail_status = 'error') as errors
  from activity_results
)
select jsonb_build_object(
  'summary', (select to_jsonb(summary) from summary),
  'activities', coalesce((select jsonb_agg(jsonb_build_object(
    'id', garmin_activity_id, 'startTime', start_time, 'activityName', activity_name, 'sport', sport,
    'distanceM', distance_m, 'durationS', duration_s, 'inBandM', in_band_m,
    'inBandS', in_band_s, 'paceSPerKm', case when in_band_m > 0 then in_band_s / (in_band_m / 1000.0) else null end,
    'percentage', percentage, 'detailStatus', detail_status, 'detailError', detail_error,
    'sampleCount', sample_count,
    'laps', coalesce((select jsonb_agg(jsonb_build_object(
      'index', l.lap_index, 'distanceM', l.distance_m, 'durationS', l.duration_s,
      'paceSPerKm', case when l.distance_m > 0 then l.duration_s / (l.distance_m / 1000.0) else null end,
      'intensity', l.intensity,
      'inBand', l.distance_m > 0 and l.duration_s / (l.distance_m / 1000.0) between p_min_pace_s and p_max_pace_s
        and coalesce(l.intensity, '') not in ('rest', 'recovery', '1', '4')
    ) order by l.lap_index) from activity_laps l where l.activity_id = activity_results.id), '[]'::jsonb)
  ) order by start_time desc) from activity_results), '[]'::jsonb),
  'monthly', coalesce((select jsonb_agg(to_jsonb(monthly) order by month) from monthly), '[]'::jsonb),
  'top10', coalesce((select jsonb_agg(to_jsonb(top_row)) from (
    select garmin_activity_id as id, start_time as "startTime", activity_name as "activityName", sport,
      distance_m as "distanceM", duration_s as "durationS", in_band_m as "inBandM",
      in_band_s as "inBandS", case when in_band_m > 0 then in_band_s / (in_band_m / 1000.0) else null end as "paceSPerKm",
      percentage, detail_status as "detailStatus"
    from activity_results where in_band_m > 0 order by in_band_m desc, start_time desc limit 10
  ) top_row), '[]'::jsonb)
);
$$;

revoke all on function pace_analysis(uuid, integer, integer) from public, anon, authenticated;
grant execute on function pace_analysis(uuid, integer, integer) to service_role;
