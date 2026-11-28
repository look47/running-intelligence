import { db } from './db';
import { GarminHttpSource, type GarminSource } from './garmin/client';
import { garminApiKeyForUser } from './garmin/credentials';
import { decodeGarminActivity } from './garmin/fit';

const LIMIT = 100, sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function retry<T>(fn: () => Promise<T>, n = 3): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e: any) { if (!e.retry || i >= n - 1) throw e; await sleep(500 * 2 ** i); }
  }
}
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Backfill (until complete): resumable full-history import in pages of 100.
 * Afterwards: incremental, last 21 days each run (overlap catches edits). Upserts on (user, garmin id): duplicate-safe.
 */
export async function runSync(user: string, source?: GarminSource, maxPages = 5) {
  let logId: string | undefined;
  let imported = 0;
  const step = (name: string, error: { message: string } | null) => { if (error) throw new Error(`[${name}] ${error.message}`); };
  try {
    const sb = db(), garmin = source ?? new GarminHttpSource(await garminApiKeyForUser(user));
    const ins = await sb.from('sync_logs').insert({ user_id: user, kind: 'activities', status: 'running' }).select('id').single();
    step('write sync_logs', ins.error);
    logId = ins.data!.id;
    const bfr = await sb.from('sync_logs').select('id,status,imported').eq('user_id', user).eq('kind', 'backfill-all').limit(1);
    step('read backfill state', bfr.error);
    const bf = bfr.data?.[0];
    const backfilling = bf?.status !== 'done';
    let offset = backfilling ? bf?.imported ?? 0 : 0, done = !backfilling;
    const startDate = backfilling ? '2000-01-01' : ymd(new Date(Date.now() - 21 * 864e5)), endDate = ymd(new Date(Date.now() + 864e5));
    for (let p = 0; p < maxPages; p++) {
      const items = await retry(() => garmin.fetchActivities({ startDate, endDate, start: offset, limit: LIMIT }));
      const seen = new Set<string>();
      const rows = items.filter(a => a.start_time && !seen.has(a.garmin_activity_id) && seen.add(a.garmin_activity_id)).map(a => ({ ...a, user_id: user }));
      if (rows.length) {
        const up = await sb.from('activities').upsert(rows, { onConflict: 'user_id,garmin_activity_id' });
        step('save activities', up.error);
        imported += rows.length;
      }
      offset += items.length;
      if (items.length < LIMIT) { done = true; break; }
    }
    if (backfilling) {
      const r = await sb.from('sync_logs').upsert({ ...(bf ? { id: bf.id } : {}), user_id: user, kind: 'backfill-all', status: done ? 'done' : 'partial', imported: offset });
      step('save backfill state', r.error);
    }
    await sb.from('sync_logs').update({ status: 'ok', imported, finished_at: new Date().toISOString() }).eq('id', logId);
    return { ok: true, imported, mode: backfilling ? (done ? 'backfill-complete' : 'backfill-partial: call again') : 'incremental' };
  } catch (e: any) {
    const msg = String(e?.message ?? e).slice(0, 500);
    if (logId) await db().from('sync_logs').update({ status: 'error', imported, error: msg, finished_at: new Date().toISOString() }).eq('id', logId);
    return { ok: false, imported, error: msg };
  }
}

/** Imports FIT lap summaries and second-level pace samples for a small resumable batch. */
export async function importActivityDetails(user: string, maxActivities = 3, retryFailed = false) {
  const sb = db(), source = new GarminHttpSource(await garminApiKeyForUser(user));
  if (retryFailed) {
    const reset = await sb.from('activities').update({ detail_status: 'pending', detail_error: null })
      .eq('user_id', user).eq('detail_status', 'error').or('sport.is.null,sport.ilike.%run%');
    if (reset.error) throw new Error(reset.error.message);
  }
  const pending = await sb.from('activities').select('id,garmin_activity_id,start_time')
    .eq('user_id', user).eq('detail_status', 'pending').or('sport.is.null,sport.ilike.%run%')
    .order('start_time', { ascending: true }).limit(maxActivities);
  if (pending.error) throw new Error(pending.error.message);
  let imported = 0, failed = 0;
  for (const activity of pending.data ?? []) {
    try {
      const fit = await retry(() => source.downloadActivityFit(activity.garmin_activity_id));
      const detail = decodeGarminActivity(fit, activity.start_time);
      const laps = detail.laps.map(l => ({ ...l, activity_id: activity.id }));
      const records = detail.records.map(r => ({ ...r, activity_id: activity.id }));
      for (let i = 0; i < laps.length; i += 500) {
        const result = await sb.from('activity_laps').upsert(laps.slice(i, i + 500), { onConflict: 'activity_id,lap_index' });
        if (result.error) throw new Error(result.error.message);
      }
      for (let i = 0; i < records.length; i += 500) {
        const result = await sb.from('activity_records').upsert(records.slice(i, i + 500), { onConflict: 'activity_id,t_offset_s' });
        if (result.error) throw new Error(result.error.message);
      }
      const updated = await sb.from('activities').update({ detail_status: 'done', detail_error: null }).eq('id', activity.id);
      if (updated.error) throw new Error(updated.error.message);
      imported++;
    } catch (error) {
      const message = String((error as Error)?.message ?? error).slice(0, 500);
      await sb.from('activities').update({ detail_status: 'error', detail_error: message }).eq('id', activity.id);
      failed++;
    }
  }
  const [{ count: remaining }, { count: errors }] = await Promise.all([
    sb.from('activities').select('id', { count: 'exact', head: true }).eq('user_id', user).eq('detail_status', 'pending').or('sport.is.null,sport.ilike.%run%'),
    sb.from('activities').select('id', { count: 'exact', head: true }).eq('user_id', user).eq('detail_status', 'error').or('sport.is.null,sport.ilike.%run%'),
  ]);
  return { ok: true, imported, failed, remaining: remaining ?? 0, errors: errors ?? 0, done: (remaining ?? 0) === 0 };
}
