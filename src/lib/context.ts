import { db } from './db';
import { weeklyKm, weeklyActivityBreakdown, avg, loadMetrics, intensityDistribution, conservativeWorkout, predictRaces, predictDistanceTargets, isLongRun, decoupling, type Act } from './analytics';

export async function buildContext(user: string) {
  const sb = db();
  const [{ data: prof }, { data: sync }, { data: backfill }, { data: race }, { data: authUser }] = await Promise.all([
    sb.from('profiles').select('max_hr').eq('id', user).maybeSingle(),
    sb.from('sync_logs').select('status,started_at,finished_at,imported,error').eq('user_id', user).eq('kind', 'activities').order('started_at', { ascending: false }).limit(1),
    sb.from('sync_logs').select('status,imported,started_at').eq('user_id', user).eq('kind', 'backfill-all').limit(1).maybeSingle(),
    sb.from('races').select('name,race_date,distance_m,goal_time_s').eq('user_id', user).eq('is_active', true).order('race_date').limit(1),
    sb.auth.admin.getUserById(user),
  ]);
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const page = await sb.from('activities').select('id,garmin_activity_id,start_time,activity_name,sport,distance_m,duration_s,avg_hr,training_load,elevation_gain_m,detail_status')
      .eq('user_id', user).order('start_time', { ascending: false }).range(from, from + 999);
    if (page.error) throw new Error(page.error.message);
    rows.push(...(page.data ?? []));
    if ((page.data?.length ?? 0) < 1000) break;
  }
  const maxHr = prof?.max_hr ?? 193;
  const runs = (rows ?? []).filter(r => !r.sport || /run/i.test(r.sport));
  const acts: Act[] = runs.map(r => ({ id: r.garmin_activity_id, startTime: r.start_time, distanceM: +r.distance_m || 0, durationS: +r.duration_s || 0, activityName: r.activity_name || 'Corsa', avgHr: r.avg_hr ?? undefined, trainingLoad: r.training_load ?? undefined, elevationGainM: r.elevation_gain_m ?? undefined }));
  const displayName = String(authUser.user?.user_metadata?.full_name ?? authUser.user?.user_metadata?.name ?? authUser.user?.user_metadata?.preferred_name ?? '').trim() || 'Luca';
  const now = new Date();
  const currentLocalYear = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Rome', year: 'numeric' }).format(now));
  const localMonth = (date: string) => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Rome', month: 'numeric' }).format(new Date(date))) - 1;
  const localYear = (date: string) => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Rome', year: 'numeric' }).format(new Date(date)));
  const yearRuns = runs.filter(r => localYear(r.start_time) === currentLocalYear);
  const yearlyMonths = Array.from({ length: 12 }, (_, month) => {
    const sessions = yearRuns.filter(r => localMonth(r.start_time) === month);
    return { month, km: sessions.reduce((sum, r) => sum + (+r.distance_m || 0), 0) / 1000, count: sessions.length,
      sessions: sessions.map(r => ({ id: r.garmin_activity_id, startTime: r.start_time, activityName: r.activity_name || 'Corsa', sport: r.sport, distanceM: +r.distance_m || 0, durationS: +r.duration_s || 0 })) };
  });
  const firstRun = runs.reduce((first: string | null, r) => !first || r.start_time < first ? r.start_time : first, null);
  const wk = weeklyKm(acts, 12);
  const predictionEfforts = runs.filter(r => Number(r.distance_m) >= 1000 && Number(r.duration_s) > 0).map(r => ({
    id: String(r.garmin_activity_id), date: String(r.start_time), name: String(r.activity_name || r.sport || 'Corsa'),
    distanceM: Number(r.distance_m), timeS: Number(r.duration_s),
  }));
  const avgWeeklyKm = wk.slice(-4).reduce((a, b) => a + b, 0) / 4;
  const distancePredictions = predictDistanceTargets(predictionEfforts, avgWeeklyKm);
  const activeRace = race?.[0] ?? null;
  const raceDistancePrediction = activeRace?.distance_m
    ? distancePredictions.filter(p => p.prediction).sort((a, b) => Math.abs(a.distanceM - Number(activeRace.distance_m)) - Math.abs(b.distanceM - Number(activeRace.distance_m)))[0]
    : undefined;
  return {
    generatedAt: now.toISOString(), displayName, lastSync: sync?.[0] ?? null, backfill: backfill ?? null, activeRace,
    allTime: { km: acts.reduce((sum, a) => sum + a.distanceM, 0) / 1000, firstRun }, yearly: { year: currentLocalYear, months: yearlyMonths },
    dataQuality: { runsImported: acts.length, note: acts.length < 5 ? 'insufficient data' : 'ok', splitsAvailable: runs.some(r => r.detail_status === 'done'), wellnessAvailable: false },
    weeklyKm12: wk, weeklyBreakdown: weeklyActivityBreakdown(acts, 12), avgWeeklyKm: { w4: avg(wk.slice(-4)), w8: avg(wk.slice(-8)), w12: avg(wk) },
    load: loadMetrics(acts, maxHr), intensityKm28d: intensityDistribution(acts.filter(a => Date.now() - new Date(a.startTime).getTime() < 28 * 864e5), maxHr),
    longRuns: acts.filter(isLongRun).slice(0, 5).map(a => ({ date: a.startTime, km: a.distanceM / 1000, avgHr: a.avgHr ?? null, decoupling: a.splits ? decoupling(a.splits) : null })),
    recent: acts.slice(0, 14),
    racePredictions: predictRaces(predictionEfforts, avgWeeklyKm),
    raceDistancePredictions: distancePredictions,
    predictionActivities: predictionEfforts.filter(a => Date.now() - new Date(a.date).getTime() >= 0 && Date.now() - new Date(a.date).getTime() <= 84 * 864e5),
    fallbackWorkout: conservativeWorkout(acts, maxHr, new Date(), activeRace ?? undefined, raceDistancePrediction?.prediction?.timeMidS),
  };
}
