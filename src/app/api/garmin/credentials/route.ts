import { authenticatedUser, unauthorized } from '@/lib/auth';
import { GarminHttpSource } from '@/lib/garmin/client';
import { garminConnectionStatus, removeGarminApiKey, saveGarminApiKey } from '@/lib/garmin/credentials';

export const maxDuration = 30;

export async function GET(req: Request) {
  const user = await authenticatedUser(req);
  if (!user) return unauthorized();
  try { return Response.json(await garminConnectionStatus(user.id)); }
  catch (error) { return Response.json({ error: String((error as Error)?.message ?? error) }, { status: 500 }); }
}

export async function POST(req: Request) {
  const user = await authenticatedUser(req);
  if (!user) return unauthorized();
  let apiKey = '';
  try { apiKey = String((await req.json())?.apiKey ?? '').trim(); } catch {}
  if (apiKey.length < 20 || apiKey.length > 4096) return Response.json({ error: 'Incolla una chiave Garmin valida.' }, { status: 400 });
  try {
    await new GarminHttpSource(apiKey).get('/activitylist-service/activities/search/activities', { start: 0, limit: 1 });
    await saveGarminApiKey(user.id, apiKey);
    return Response.json({ ok: true, ...(await garminConnectionStatus(user.id)) });
  } catch (error) {
    return Response.json({ error: String((error as Error)?.message ?? error) }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const user = await authenticatedUser(req);
  if (!user) return unauthorized();
  try { return Response.json({ ok: true, ...(await removeGarminApiKey(user.id)) }); }
  catch (error) { return Response.json({ error: String((error as Error)?.message ?? error) }, { status: 500 }); }
}
