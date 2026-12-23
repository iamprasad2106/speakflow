import { jsonResponse, getSessionUser, buildClearSessionCookie } from '../_lib/auth.js';

export async function onRequestPost({ request, env }) {
  try {
    const user = await getSessionUser(request, env);
    if (user?.tokenHash && env.DB) {
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(user.tokenHash).run();
    }
  } catch {
    // Still clear cookie
  }
  return jsonResponse({ ok: true }, 200, { 'Set-Cookie': buildClearSessionCookie() });
}
