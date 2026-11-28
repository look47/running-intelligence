import { Decoder, Stream, Utils } from '@garmin/fitsdk';
import { unzipSync } from 'fflate';

export interface FitLap {
  lap_index: number;
  start_offset_s: number;
  end_offset_s: number;
  distance_m: number;
  duration_s: number;
  avg_hr: number | null;
  intensity: string | null;
}

export interface FitRecord {
  t_offset_s: number;
  distance_m: number | null;
  speed_mps: number | null;
  hr: number | null;
  cadence: number | null;
  altitude_m: number | null;
  is_recovery: boolean;
}

const fitDate = (value: unknown): Date | null => {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  if (typeof value === 'number' && Number.isFinite(value)) {
    const d = Utils.convertDateTimeToDate(value);
    return Number.isFinite(d.getTime()) ? d : null;
  }
  return null;
};

const isRecovery = (value: unknown) => {
  const normalized = String(value ?? '').toLowerCase();
  return normalized === 'rest' || normalized === 'recovery' || normalized === '1' || normalized === '4';
};

/** Garmin activity downloads are ZIP archives containing the original FIT file. */
export function decodeGarminActivity(bytes: Uint8Array, activityStart: string) {
  const archive = unzipSync(bytes);
  const fit = Object.entries(archive).find(([name]) => name.toLowerCase().endsWith('.fit'))?.[1];
  if (!fit) throw new Error('Nessun file FIT nell’archivio Garmin');
  const stream = Stream.fromByteArray(fit);
  if (!Decoder.isFIT(stream)) throw new Error('Il file scaricato non è un FIT valido');
  const decoder = new Decoder(stream);
  if (!decoder.checkIntegrity()) throw new Error('Il FIT non supera il controllo di integrità');
  const { messages, errors } = decoder.read();
  if (errors.length) throw new Error(`Errore di lettura FIT: ${errors[0].message}`);

  const startMs = new Date(activityStart).getTime();
  const offset = (value: unknown, fallback = 0) => {
    const date = fitDate(value);
    return date ? Math.max(0, Math.round((date.getTime() - startMs) / 1000)) : fallback;
  };

  let cumulative = 0;
  const laps: FitLap[] = (messages.lapMesgs ?? []).map((lap, i) => {
    const duration = Number(lap.totalTimerTime ?? lap.totalElapsedTime ?? 0);
    const begin = offset(lap.startTime, cumulative);
    const end = offset(lap.timestamp, begin + duration);
    cumulative = end;
    return {
      lap_index: i + 1,
      start_offset_s: begin,
      end_offset_s: Math.max(begin, end),
      distance_m: Number(lap.totalDistance ?? 0),
      duration_s: Number(lap.totalTimerTime ?? duration),
      avg_hr: lap.avgHeartRate == null ? null : Number(lap.avgHeartRate),
      intensity: lap.intensity == null ? null : String(lap.intensity),
    };
  }).filter(l => l.distance_m > 0 && l.duration_s > 0);

  const bySecond = new Map<number, FitRecord>();
  for (const record of messages.recordMesgs ?? []) {
    const when = fitDate(record.timestamp);
    if (!when || !Number.isFinite(startMs)) continue;
    const sec = Math.max(0, Math.round((when.getTime() - startMs) / 1000));
    const lap = laps.find(l => sec >= l.start_offset_s && sec <= l.end_offset_s);
    bySecond.set(sec, {
      t_offset_s: sec,
      distance_m: record.distance == null ? null : Number(record.distance),
      speed_mps: record.speed == null && record.enhancedSpeed == null ? null : Number(record.speed ?? record.enhancedSpeed),
      hr: record.heartRate == null ? null : Number(record.heartRate),
      cadence: record.cadence == null ? null : Number(record.cadence),
      altitude_m: record.altitude == null ? null : Number(record.altitude),
      is_recovery: !!lap && isRecovery(lap.intensity),
    });
  }
  const records = [...bySecond.values()].sort((a, b) => a.t_offset_s - b.t_offset_s);
  if (!records.some(r => r.speed_mps != null && r.distance_m != null)) throw new Error('Il FIT non contiene campioni utilizzabili di passo e distanza');
  return { laps, records };
}
