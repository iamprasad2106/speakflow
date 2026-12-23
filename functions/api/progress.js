import { jsonResponse, getSessionUser, sanitizeProgressForCloud } from './_lib/auth.js';

export async function onRequestGet({ request, env }) {
  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: 'Not signed in.' }, 401);
  }

  const row = await env.DB
    .prepare('SELECT data_json, updated_at FROM user_progress WHERE user_id = ?')
    .bind(user.id)
    .first();

  let progress = null;
  if (row?.data_json) {
    try {
      progress = JSON.parse(row.data_json);
    } catch {
      progress = null;
    }
  }

  return jsonResponse({ progress, updatedAt: row?.updated_at || null });
}

export async function onRequestPut({ request, env }) {
  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: 'Not signed in.' }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  const clean = sanitizeProgressForCloud(body?.progress);
  if (!clean) {
    return jsonResponse({ error: 'Missing progress object.' }, 400);
  }

  const serialized = JSON.stringify(clean);
  if (serialized.length > 250000) {
    return jsonResponse({ error: 'Progress payload too large.' }, 413);
  }

  const now = new Date().toISOString();
  await env.DB
    .prepare(
      `INSERT INTO user_progress (user_id, data_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`
    )
    .bind(user.id, serialized, now)
    .run();

  return jsonResponse({ ok: true, updatedAt: now });
}
