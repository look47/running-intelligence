import { authenticatedUser, unauthorized } from '@/lib/auth';
import { db } from '@/lib/db';

export const maxDuration = 60;

export async function GET(req: Request) {
  const user = await authenticatedUser(req);
  if (!user) return unauthorized();
  const url = new URL(req.url);
  const min = Number(url.searchParams.get('min'));
  const max = Number(url.searchParams.get('max'));
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 120 || max > 3600 || min >= max) {
    return Response.json({ error: 'Intervallo di passo non valido' }, { status: 400 });
  }
  const { data, error } = await db().rpc('pace_analysis', {
    p_user_id: user.id, p_min_pace_s: min, p_max_pace_s: max,
  });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json(data);
}
