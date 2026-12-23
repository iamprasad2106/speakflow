/**
 * Optional Cloudflare Pages Function: POST /api/tutor
 *
 * To enable live AI tutoring for all visitors without exposing an API key
 * in the browser, add these environment variables in Cloudflare Pages:
 *   - OPENAI_API_KEY (or AI_API_KEY): Your OpenAI-compatible API key
 *   - AI_BASE_URL (optional): Defaults to https://api.openai.com/v1/chat/completions
 *   - AI_MODEL (optional): Defaults to gpt-4o-mini
 *
 * If no key is configured, returns { configured: false } so SpeakFlow
 * seamlessly falls back to its built-in offline coach.
 */

const LANG_NAMES = {
  hi: 'Hindi',
  mr: 'Marathi',
  ta: 'Tamil',
  te: 'Telugu',
  kn: 'Kannada',
  bn: 'Bengali',
  gu: 'Gujarati',
  en: 'simple English',
};

export async function onRequestPost(context) {
  const { request, env } = context;
  const apiKey = env.OPENAI_API_KEY || env.AI_API_KEY;

  if (!apiKey) {
    return jsonResponse({ configured: false, message: 'No AI API key configured on server.' }, 200);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  const message = String(body?.message || '').trim().slice(0, 1000);
  if (!message) {
    return jsonResponse({ error: 'Message is required' }, 400);
  }

  const nativeLang = LANG_NAMES[body?.nativeLang] ? body.nativeLang : 'hi';
  const langLabel = LANG_NAMES[nativeLang];
  const history = Array.isArray(body?.history) ? body.history.slice(-6) : [];

  const endpoint = env.AI_BASE_URL || 'https://api.openai.com/v1/chat/completions';
  const model = env.AI_MODEL || 'gpt-4o-mini';

  const systemPrompt = `You are Nova, a warm, patient spoken-English tutor. Help Indian learners speak natural, confident English without fear of mistakes.
Respond strictly as JSON with keys:
- "reply": encouraging short English reply (1-2 sentences)
- "corrected": improved natural English sentence (or null if no correction is needed)
- "explanation": clear, friendly explanation written in ${langLabel} (1-2 sentences)
- "tip": one short practical speaking tip in English.`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          ...history
            .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
            .map((h) => ({ role: h.role, content: h.content.slice(0, 500) })),
          { role: 'user', content: message },
        ],
      }),
    });

    if (!res.ok) {
      return jsonResponse({ configured: true, error: `Upstream AI error (${res.status})` }, 502);
    }

    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content || '';
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = { reply: raw, corrected: null, explanation: '', tip: '' };
    }

    return jsonResponse({
      configured: true,
      reply: parsed.reply || 'Nice try! Keep practicing aloud.',
      corrected: parsed.corrected || null,
      explanation: parsed.explanation || '',
      tip: parsed.tip || '',
    });
  } catch {
    return jsonResponse({ configured: true, error: 'Could not reach AI provider' }, 502);
  }
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
