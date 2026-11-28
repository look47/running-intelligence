import { authenticatedUser, unauthorized } from "@/lib/auth";
import { buildContext } from "@/lib/context";
export async function GET(req: Request) { const user = await authenticatedUser(req); return user ? Response.json(await buildContext(user.id)) : unauthorized(); }
