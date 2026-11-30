import { createClient } from '@supabase/supabase-js';
import { db } from '@/lib/db';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const username = String(body.username ?? '').trim().toLowerCase();
    const { data: profile } = await db()
      .from('profiles').select('id').eq('username', username).maybeSingle();
    if (!profile) return Response.json({ ok: true });

    const { data: account } = await db().auth.admin.getUserById(profile.id);
    const email = account.user?.email;
    if (!email || email.endsWith('@users.running-intelligence.app')) {
      return Response.json({ error: 'Questo account non ha un’email di recupero configurata.' }, { status: 400 });
    }

    const auth = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { error } = await auth.auth.resetPasswordForEmail(email, { redirectTo: new URL(req.url).origin });
    if (error) return Response.json({ error: 'Non è stato possibile inviare il ripristino. Riprova.' }, { status: 400 });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: 'Non è stato possibile inviare il ripristino. Riprova.' }, { status: 500 });
  }
}

