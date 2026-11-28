import { timingSafeEqual } from 'node:crypto';
import { db } from '@/lib/db';
const eq = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export async function authenticatedUser(req: Request) {
  const match = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const { data, error } = await db().auth.getUser(match[1]);
  return error ? null : data.user;
}
export function cronAuthorized(req: Request) {
  const s = process.env.CRON_SECRET?.trim(), h = req.headers.get('authorization')?.trim();
  return !!s && !!h && eq(h, `Bearer ${s}`);
}
export const unauthorized = () => Response.json({ error: 'unauthorized' }, { status: 401 });
