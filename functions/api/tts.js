import {
  DEFAULT_EDGE_VOICE,
  EDGE_VOICE_IDS,
  createAudioStream,
} from './_lib/edge-tts.js';

/**
 * Cloudflare Pages Function: GET/POST /api/tts
 *
 * Synthesizes speech with Microsoft Edge's online neural voices and returns
 * audio/mpeg. No API key is required. The browser falls back to its built-in
 * speechSynthesis voice if this endpoint is unreachable.
 */

const MAX_TEXT_LENGTH = 600;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 60;
const rateBuckets = new Map();

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function isRateLimited(request) {
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const now = Date.now();
  let bucket = rateBuckets.get(ip);
  if (!bucket || now - bucket.start >= RATE_WINDOW_MS) {
    bucket = { start: now, count: 0 };
    rateBuckets.set(ip, bucket);
  }
  bucket.count += 1;

  // Keep the isolate's map bounded on long-lived instances.
  if (rateBuckets.size > 2000) {
    for (const [key, value] of rateBuckets) {
      if (now - value.start >= RATE_WINDOW_MS) rateBuckets.delete(key);
    }
  }
  return bucket.count > RATE_LIMIT;
}

function parseInput(rawText, rawVoice) {
  const text = typeof rawText === 'string' ? rawText.trim() : '';
  if (!text) {
    return { error: 'Text is required.' };
  }
  if (text.length > MAX_TEXT_LENGTH) {
    return { error: `Text must be ${MAX_TEXT_LENGTH} characters or fewer.` };
  }

  let voice = typeof rawVoice === 'string' && rawVoice.trim() ? rawVoice.trim() : DEFAULT_EDGE_VOICE;
  if (!EDGE_VOICE_IDS.includes(voice)) {
    voice = DEFAULT_EDGE_VOICE;
  }
  return { text, voice };
}

async function primeAudioStream(stream) {
  const reader = stream.getReader();
  const firstChunk = await reader.read();
  let firstChunkConsumed = false;

  return new ReadableStream({
    async pull(controller) {
      try {
        if (!firstChunkConsumed) {
          firstChunkConsumed = true;
          if (firstChunk.done) {
            controller.close();
            return;
          }
          controller.enqueue(firstChunk.value);
          return;
        }

        const chunk = await reader.read();
        if (chunk.done) {
          controller.close();
          return;
        }
        controller.enqueue(chunk.value);
      } catch (error) {
        controller.error(error);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

async function synthesize({ text, voice }) {
  const stream = await createAudioStream({ text, voice });
  const primedStream = await primeAudioStream(stream);
  return new Response(primedStream, {
    status: 200,
    headers: {
      'Content-Type': 'audio/mpeg',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function onRequestGet({ request }) {
  if (isRateLimited(request)) {
    return jsonResponse({ error: 'Too many audio requests. Please wait a moment.' }, 429);
  }

  const url = new URL(request.url);
  const parsed = parseInput(url.searchParams.get('text'), url.searchParams.get('voice'));
  if (parsed.error) {
    return jsonResponse({ error: parsed.error }, 400);
  }

  try {
    return await synthesize(parsed);
  } catch (error) {
    console.error('Edge TTS synthesis failed', error);
    return jsonResponse({ error: 'Could not synthesize speech right now.' }, 502);
  }
}

export async function onRequestPost({ request }) {
  if (isRateLimited(request)) {
    return jsonResponse({ error: 'Too many audio requests. Please wait a moment.' }, 429);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body.' }, 400);
  }

  const parsed = parseInput(body?.text, body?.voice);
  if (parsed.error) {
    return jsonResponse({ error: parsed.error }, 400);
  }

  try {
    return await synthesize(parsed);
  } catch (error) {
    console.error('Edge TTS synthesis failed', error);
    return jsonResponse({ error: 'Could not synthesize speech right now.' }, 502);
  }
}
