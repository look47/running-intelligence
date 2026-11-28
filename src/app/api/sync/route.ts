import { authenticatedUser, unauthorized } from "@/lib/auth";
import { runSync } from "@/lib/sync";
export const maxDuration = 60;
export async function POST(req: Request) { const user = await authenticatedUser(req); return user ? Response.json(await runSync(user.id)) : unauthorized(); }
