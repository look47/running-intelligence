import { cronAuthorized, unauthorized } from "@/lib/auth";
import { runSync } from "@/lib/sync";
import { db } from "@/lib/db";
export const maxDuration = 60;
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return unauthorized();
  const { data, error } = await db().from('profiles').select('id');
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const accounts = [];
  for (const profile of data ?? []) accounts.push({ userId: profile.id, ...(await runSync(profile.id, undefined, 2)) });
  return Response.json({ ok: true, accounts });
}
