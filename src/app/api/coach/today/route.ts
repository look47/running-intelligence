import { authenticatedUser, unauthorized } from "@/lib/auth";
import { buildContext } from "@/lib/context";
import { runSync } from "@/lib/sync";
export const maxDuration = 60;
export async function GET(req: Request) {
  const user = await authenticatedUser(req);
  if (!user) return unauthorized();
  const sync = await runSync(user.id, undefined, 2);
  return Response.json({ sync, ...(await buildContext(user.id)) });
}
