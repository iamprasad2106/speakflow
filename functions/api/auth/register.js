import {
  jsonResponse,
  hashPassword,
  createSession,
  buildSessionCookie,
  sanitizeProgressForCloud,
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

  const name = String(body?.name || '').trim().slice(0, 60);
  const email = String(body?.email || '').trim().toLowerCase().slice(0, 160);
  const password = String(body?.password || '');

  if (!name || name.length < 2) {
    return jsonResponse({ error: 'Please enter your name (at least 2 characters).' }, 400);
  }
  if (!isValidEmail(email)) {
    return jsonResponse({ error: 'Please enter a valid email address.' }, 400);
  }
  if (password.length < 6) {
    return jsonResponse({ error: 'Password must be at least 6 characters.' }, 400);
  }

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) {
    return jsonResponse({ error: 'An account with this email already exists. Try signing in.' }, 409);
  }

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(password);

  await env.DB
    .prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(userId, email, name, passwordHash, now)
    .run();

  const initialProgress = sanitizeProgressForCloud(body?.progress);
  if (initialProgress) {
    await env.DB
      .prepare('INSERT INTO user_progress (user_id, data_json, updated_at) VALUES (?, ?, ?)')
      .bind(userId, JSON.stringify(initialProgress), now)
      .run();
  }

  const token = await createSession(env.DB, userId);

  return jsonResponse(
    {
      user: { id: userId, email, name, createdAt: now },
      progress: initialProgress,
      updatedAt: initialProgress ? now : null,
    },
    201,
    { 'Set-Cookie': buildSessionCookie(token) }
  );
}
