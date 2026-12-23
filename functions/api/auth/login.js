import {
  jsonResponse,
  verifyPassword,
  createSession,
  buildSessionCookie,
  isValidEmail,
} from '../_lib/auth.js';

export async function onRequestPost({ request, env }) {
  if (!env.DB) {
    return jsonResponse({ error: 'Account database is not configured.' }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  const email = String(body?.email || '').trim().toLowerCase();
  const password = String(body?.password || '');

  if (!isValidEmail(email) || !password) {
    return jsonResponse({ error: 'Enter your email and password.' }, 400);
  }

  const user = await env.DB
    .prepare('SELECT id, email, name, password_hash, created_at FROM users WHERE email = ?')
    .bind(email)
    .first();

  if (!user) {
    return jsonResponse({ error: 'Incorrect email or password.' }, 401);
  }

  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) {
    return jsonResponse({ error: 'Incorrect email or password.' }, 401);
  }

  const token = await createSession(env.DB, user.id);
  const progRow = await env.DB
    .prepare('SELECT data_json, updated_at FROM user_progress WHERE user_id = ?')
    .bind(user.id)
    .first();

  let progress = null;
  if (progRow?.data_json) {
    try {
      progress = JSON.parse(progRow.data_json);
    } catch {
      progress = null;
    }
  }

  return jsonResponse(
    {
      user: { id: user.id, email: user.email, name: user.name, createdAt: user.created_at },
      progress,
      updatedAt: progRow?.updated_at || null,
    },
    200,
    { 'Set-Cookie': buildSessionCookie(token) }
  );
}
