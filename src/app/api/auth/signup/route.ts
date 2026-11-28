import { db } from '@/lib/db';

const validUsername = /^[a-z0-9][a-z0-9._-]{2,23}$/;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const username = String(body.username ?? '').trim().toLowerCase();
    const displayName = String(body.displayName ?? '').trim().slice(0, 80);
    const password = String(body.password ?? '');

    if (!validUsername.test(username)) {
      return Response.json({ error: 'Usa 3–24 caratteri: lettere, numeri, punto, trattino o underscore.' }, { status: 400 });
    }
    if (password.length < 6) {
      return Response.json({ error: 'La password deve avere almeno 6 caratteri.' }, { status: 400 });
    }
    if (password.length > 72) {
      return Response.json({ error: 'La password è troppo lunga (massimo 72 caratteri).' }, { status: 400 });
    }

    // Supabase Auth uses email internally. This synthetic address is confirmed by the
    // server and is only a stable credential identifier; no email is sent.
    const email = `${username}@users.running-intelligence.app`;
    const { data, error } = await db().auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { username, full_name: displayName || username },
    });

    if (error) {
      const message = /already|duplicate|unique/i.test(error.message)
        ? 'Questo nome utente è già in uso.'
        : error.message;
      return Response.json({ error: message }, { status: 400 });
    }
    if (!data.user) return Response.json({ error: 'Non è stato possibile creare l’account.' }, { status: 500 });

    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: 'Richiesta non valida.' }, { status: 400 });
  }
}

