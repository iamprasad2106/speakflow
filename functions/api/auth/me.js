import { jsonResponse, getSessionUser } from '../_lib/auth.js';

export async function onRequestGet({ request, env }) {
  if (!env.DB) {
    return jsonResponse({ user: null, configured: false }, 200);
  }

  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ user: null, configured: true }, 200);
  }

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

  return jsonResponse({
    configured: true,
    user: { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt },
    progress,
    updatedAt: progRow?.updated_at || null,
  });
}
