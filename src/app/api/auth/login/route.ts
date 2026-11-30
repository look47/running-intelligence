import { createClient } from '@supabase/supabase-js';
import { db } from '@/lib/db';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const username = String(body.username ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    if (!username || username.length > 254 || !password) {
      return Response.json({ error: 'Nome utente o password non corretti.' }, { status: 401 });
    }

    const { data: profile, error: profileError } = await db()
      .from('profiles').select('id').eq('username', username).maybeSingle();
    if (profileError || !profile) {
      return Response.json({ error: 'Nome utente o password non corretti.' }, { status: 401 });
    }

    const { data: account, error: accountError } = await db().auth.admin.getUserById(profile.id);
    if (accountError || !account.user?.email) {
      return Response.json({ error: 'Nome utente o password non corretti.' }, { status: 401 });
    }

    const auth = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data, error } = await auth.auth.signInWithPassword({ email: account.user.email, password });
    if (error || !data.session) {
      return Response.json({ error: 'Nome utente o password non corretti.' }, { status: 401 });
    }

    return Response.json({ session: data.session });
  } catch {
    return Response.json({ error: 'Non è stato possibile accedere. Riprova.' }, { status: 500 });
  }
}

