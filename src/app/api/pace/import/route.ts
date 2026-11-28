import { authenticatedUser, unauthorized } from '@/lib/auth';
import { importActivityDetails } from '@/lib/sync';

export const maxDuration = 60;

export async function POST(req: Request) {
  const user = await authenticatedUser(req);
  if (!user) return unauthorized();
  let retryFailed = false;
  try { retryFailed = (await req.json())?.retryFailed === true; } catch {}
  try { return Response.json(await importActivityDetails(user.id, 3, retryFailed)); }
  catch (error) { return Response.json({ ok: false, error: String((error as Error)?.message ?? error) }, { status: 500 }); }
}
