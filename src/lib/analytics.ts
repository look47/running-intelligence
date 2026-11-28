export interface Split { distanceM: number; durationS: number; avgHr?: number }
export interface Act {
  id: string; startTime: string; distanceM: number; durationS: number;
  activityName?: string;
  avgHr?: number; trainingLoad?: number; elevationGainM?: number; splits?: Split[];
}
const DAY = 86400000;
const t = (a: Act) => new Date(a.startTime).getTime();

export function weeklyKm(acts: Act[], weeks: number, now = new Date()) {
  const out: number[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const end = now.getTime() - w * 7 * DAY, start = end - 7 * DAY;
    out.push(acts.filter(a => t(a) > start && t(a) <= end).reduce((s, a) => s + a.distanceM, 0) / 1000);
  }
  return out;
}
export function weeklyActivityBreakdown(acts: Act[], weeks: number, now = new Date()) {
  const out = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const end = now.getTime() - w * 7 * DAY, start = end - 7 * DAY;
    const sessions = acts.filter(a => t(a) > start && t(a) <= end).map(a => ({
      id: a.id, startTime: a.startTime, distanceM: a.distanceM, durationS: a.durationS,
      activityName: a.activityName || 'Corsa',
    }));
    out.push({ start: new Date(start).toISOString(), end: new Date(end).toISOString(),
      km: sessions.reduce((sum, a) => sum + a.distanceM, 0) / 1000, sessions });
  }
  return out;
}
export const avg = (x: number[]) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : 0);

/** Session load: Garmin value if present, else duration(min) x intensity factor from avg HR / maxHR. Flagged by source. */
export function sessionLoad(a: Act, maxHr: number) {
  if (a.trainingLoad != null) return { load: a.trainingLoad, source: 'garmin' as const };
  const f = a.avgHr ? Math.max(0.5, a.avgHr / maxHr) : 0.7;
  return { load: (a.durationS / 60) * f * f * 1.2, source: 'estimated' as const };
}
/** Rolling-average acute (7d) vs chronic (28d) load. ACWR is context only, not an injury predictor. */
export function loadMetrics(acts: Act[], maxHr: number, now = new Date()) {
  const daily: number[] = Array(28).fill(0);
  let estimated = 0;
  for (const a of acts) {
    const d = Math.floor((now.getTime() - t(a)) / DAY);
    if (d >= 0 && d < 28) { const s = sessionLoad(a, maxHr); daily[d] += s.load; if (s.source === 'estimated') estimated++; }
  }
  const acute = avg(daily.slice(0, 7)), chronic = avg(daily);
  const wk = daily.slice(0, 7), m = avg(wk), sd = Math.sqrt(avg(wk.map(x => (x - m) ** 2)));
  const monotony = sd > 0 ? m / sd : null;
  return { acute, chronic, acwr: chronic > 0 ? acute / chronic : null,
    monotony, strain: monotony ? monotony * wk.reduce((a, b) => a + b, 0) : null, estimatedSessions: estimated };
}
/** Approximation by activity average HR (no per-record data): easy <78%, moderate <87%, threshold <93%, high otherwise. */
export function intensityDistribution(acts: Act[], maxHr: number) {
  const z = { easy: 0, moderate: 0, threshold: 0, high: 0, unknown: 0 };
  for (const a of acts) {
    const km = a.distanceM / 1000;
    if (!a.avgHr) { z.unknown += km; continue; }
    const p = a.avgHr / maxHr;
    z[p < 0.78 ? 'easy' : p < 0.87 ? 'moderate' : p < 0.93 ? 'threshold' : 'high'] += km;
  }
  return z;
}
/** Aerobic decoupling: efficiency (speed/HR) first half vs second half, in %. Positive = drift. */
export function decoupling(splits: Split[]) {
  const ok = splits.filter(s => s.avgHr && s.durationS > 0);
  if (ok.length < 4) return null;
  const ef = (xs: Split[]) => {
    const d = xs.reduce((a, s) => a + s.distanceM, 0), tt = xs.reduce((a, s) => a + s.durationS, 0);
    return d / tt / avg(xs.map(s => s.avgHr!));
  };
  const h = Math.floor(ok.length / 2), e1 = ef(ok.slice(0, h)), e2 = ef(ok.slice(h));
  return ((e1 - e2) / e1) * 100;
}
export const isLongRun = (a: Act) => a.distanceM >= 18000 || a.durationS >= 5400;

export interface Effort { distanceM: number; timeS: number; date: string }
export interface DistancePrediction {
  distanceM: number; timeLowS: number; timeMidS: number; timeHighS: number;
  reliability: number; reliabilityLabel: 'bassa' | 'media' | 'alta';
  basis: { id: string; date: string; name: string; distanceM: number; timeS: number };
}
const RACE_TARGETS = [
  { key: '1 km', distanceM: 1000 }, { key: '5 km', distanceM: 5000 },
  { key: '10 km', distanceM: 10000 }, { key: '21 km', distanceM: 21097.5 },
  { key: '30 km', distanceM: 30000 }, { key: '42 km', distanceM: 42195 },
] as const;
/** Indicative Riegel projections. Bands are display ranges capped at 1% total width, not statistical confidence intervals. */
export function predictDistanceTargets(efforts: (Effort & { id: string; name: string })[], avgWeeklyKm: number, now = new Date()) {
  const recent = efforts.filter(e => e.distanceM > 0 && e.timeS > 0 && now.getTime() - new Date(e.date).getTime() >= 0 && now.getTime() - new Date(e.date).getTime() <= 84 * DAY);
  return RACE_TARGETS.map(target => {
    // Keep one coherent pool across targets so short-distance projections can use a longer recent benchmark;
    // reliability then falls as the benchmark distance diverges from the requested race distance.
    const pool = recent.filter(e => e.distanceM >= Math.min(1000, target.distanceM * 0.18) && e.distanceM <= 42195);
    if (!pool.length) return { ...target, prediction: null, unavailable: 'Nessuna corsa utilizzabile nelle ultime 12 settimane.' };
    // Use the strongest pace in the recent comparable pool; this may be a training activity, not an all-out race.
    const basis = pool.reduce((best, e) => e.timeS / e.distanceM < best.timeS / best.distanceM ? e : best);
    const mid = basis.timeS * (target.distanceM / basis.distanceM) ** (target.distanceM >= 30000 ? 1.07 : 1.06);
    const ageDays = Math.max(0, (now.getTime() - new Date(basis.date).getTime()) / DAY);
    const closeness = Math.exp(-Math.abs(Math.log(target.distanceM / basis.distanceM)));
    const sampleBonus = Math.min(10, Math.max(0, recent.length - 1) * 2);
    const volumeBonus = target.distanceM >= 21000 ? Math.min(10, avgWeeklyKm / 6) : 5;
    const reliability = Math.round(Math.max(15, Math.min(90, 45 + closeness * 25 + sampleBonus + volumeBonus - ageDays / 8)));
    const reliabilityLabel = reliability >= 75 ? 'alta' : reliability >= 55 ? 'media' : 'bassa';
    return { ...target, prediction: {
      distanceM: target.distanceM, timeLowS: mid * 0.995, timeMidS: mid, timeHighS: mid * 1.005,
      reliability, reliabilityLabel,
      basis: { id: basis.id, date: basis.date, name: basis.name, distanceM: basis.distanceM, timeS: basis.timeS },
    } satisfies DistancePrediction };
  });
}
const TARGETS = { '5K': 5000, '10K': 10000, Half: 21097.5, Marathon: 42195 } as const;
export interface Prediction { low: number; mid: number; high: number; confidence: 'low' | 'medium'; basis: string }
/** Riegel-based ranges from efforts in the last 12 weeks. Marathon needs a >=10K effort and ~weekly volume; never from 5K alone. */
export function predictRaces(efforts: Effort[], avgWeeklyKm: number, now = new Date()) {
  const recent = efforts.filter(e => now.getTime() - new Date(e.date).getTime() < 84 * DAY);
  const res: Record<string, Prediction | { unavailable: string }> = {};
  for (const [name, dist] of Object.entries(TARGETS)) {
    const usable = recent.filter(e => e.distanceM >= dist * 0.4 && e.distanceM <= dist * 2.5);
    const pool = name === 'Marathon' ? usable.filter(e => e.distanceM >= 10000) : usable;
    if (!pool.length) { res[name] = { unavailable: name === 'Marathon' ? 'needs a recent effort of at least 10 km' : 'no comparable recent effort' }; continue; }
    const best = pool.reduce((b, e) => (e.timeS / e.distanceM < b.timeS / b.distanceM ? e : b));
    const at = (k: number) => best.timeS * (dist / best.distanceM) ** k;
    const marathon = name === 'Marathon';
    const volPenalty = marathon && avgWeeklyKm < 60 ? 1.03 : 1;
    const mid = at(marathon ? 1.07 : 1.06) * volPenalty;
    const estimates = [at(marathon ? 1.1 : 1.07) * volPenalty, mid, at(marathon ? 1.05 : 1.045)];
    res[name] = { low: Math.min(...estimates), mid, high: Math.max(...estimates),
      confidence: marathon || Math.abs(Math.log(dist / best.distanceM)) > 0.7 ? 'low' : 'medium',
      basis: `${(best.distanceM / 1000).toFixed(1)} km on ${best.date.slice(0, 10)}` };
  }
  return res;
}

/** Conservative fallback only. Explains itself; the coach makes the final call. */
export function conservativeWorkout(acts: Act[], maxHr: number, now = new Date(), upcomingRace?: { race_date?: string; distance_m?: number; goal_time_s?: number | null }, predictedRaceTimeS?: number) {
  const raceDate = upcomingRace?.race_date?.slice(0, 10);
  const today = now.toISOString().slice(0, 10);
  const daysToRace = raceDate ? Math.round((Date.parse(`${raceDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY) : null;
  const targetTime = Number(upcomingRace?.goal_time_s) || predictedRaceTimeS;
  const targetDistance = Number(upcomingRace?.distance_m);
  const racePace = targetTime && targetDistance > 0 ? Math.round(targetTime / (targetDistance / 1000)) : null;
  const paceText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}/km`;

  if (daysToRace != null && daysToRace >= 0 && daysToRace <= 1) {
    return {
      title: daysToRace === 0 ? 'Giorno di gara' : 'Riposo pre-gara',
      detail: daysToRace === 0 ? 'Oggi c’è la gara: riscaldati con calma e parti controllato.' : 'Oggi niente corsa: riposo, idratazione e prepara il materiale per domani.',
      pace: racePace ? `${daysToRace === 0 ? 'Oggi gara' : 'Domani'}: ${paceText(racePace)} · ritmo obiettivo` : daysToRace === 0 ? 'Oggi segui il ritmo gara previsto.' : 'Oggi riposo · domani segui il ritmo gara previsto.',
      reason: '',
    };
  }

  const last7 = acts.filter(a => now.getTime() - t(a) < 7 * DAY);
  const hard = acts.filter(a => a.avgHr && a.avgHr / maxHr >= 0.87 && now.getTime() - t(a) < 3 * DAY);
  const lm = loadMetrics(acts, maxHr, now);
  const recentEasy = acts.filter(a => a.avgHr && a.avgHr / maxHr < 0.78 && a.distanceM > 0 && a.durationS > 0 && now.getTime() - t(a) >= 0 && now.getTime() - t(a) <= 28 * DAY);
  const paceSamples = recentEasy.length ? recentEasy : acts.filter(a => a.distanceM > 0 && a.durationS > 0 && now.getTime() - t(a) >= 0 && now.getTime() - t(a) <= 14 * DAY).slice(0, 3);
  const easyPace = paceSamples.length ? Math.round(paceSamples.reduce((sum, a) => sum + a.durationS, 0) / (paceSamples.reduce((sum, a) => sum + a.distanceM, 0) / 1000)) : null;
  const pace = easyPace ? `Passo facile: ${paceText(easyPace)}` : 'Passo facile: da definire sui tuoi giri recenti';
  if (acts.length < 5) return { title: 'Dati insufficienti', detail: 'Servono almeno 5 corse per proporre un allenamento.', pace, reason: '' };
  if (hard.length || (lm.acwr ?? 0) > 1.5) return { title: 'Recupero o riposo', detail: '30–40 minuti molto facili, oppure riposo se senti stanchezza.', pace, reason: hard.length ? 'Allenamento intenso negli ultimi 3 giorni.' : 'Carico recente alto rispetto alla media.' };
  return { title: 'Corsa facile', detail: '45–60 minuti a ritmo regolare, senza ripetute.', pace, reason: `${last7.length} corse negli ultimi 7 giorni.` };
}