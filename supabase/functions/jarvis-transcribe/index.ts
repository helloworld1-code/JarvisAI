import 'jsr:@supabase/functions-js/edge-runtime.d.ts';

import { requireUser } from '../_shared/require-user.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// About 4.5 MB of audio: several minutes of the app's mono voice recordings.
const MAX_AUDIO_BASE64_LENGTH = 6_000_000;
// how much a second of voice counts toward the 5-hour budget (about 3,000 tokens a minute)
const AUDIO_TOKENS_PER_SECOND = 50;
const SUPPORTED_AUDIO_TYPES: Record<string, string> = {
  'audio/m4a': 'm4a',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'm4a',
  'audio/webm': 'webm',
  'audio/wav': 'wav',
  'audio/mpeg': 'mp3',
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function decodeBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST to send a voice recording.' }, 405);
  }

  const authFailure = await requireUser(request);
  if (authFailure) return jsonResponse({ error: authFailure.error }, authFailure.status);

  const apiKey = Deno.env.get('GROQ_API_KEY');
  if (!apiKey) {
    return jsonResponse(
      { error: 'Voice transcription is not configured yet. Add GROQ_API_KEY to Supabase Edge Function secrets.' },
      503,
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'The voice request was not valid JSON.' }, 400);
  }

  // Voice shares the 5-hour budget with chat (see the usage_windows migration): each second of audio counts as
  // AUDIO_TOKENS_PER_SECOND tokens. The database functions act for the signed-in user, called with their session.
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const rpcHeaders = {
    apikey: request.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    Authorization: request.headers.get('Authorization') ?? '',
    'Content-Type': 'application/json',
  };
  const usage = await fetch(`${supabaseUrl}/rest/v1/rpc/jarvis_my_usage`, { method: 'POST', headers: rpcHeaders, body: '{}' })
    .then((response) => (response.ok ? response.json() : null))
    .then((rows) => (Array.isArray(rows) ? rows[0] : rows) as { used?: number; cap?: number; resets_at?: string | null } | null)
    .catch(() => null);
  // no answer about usage means no reply: failing open would let replies skip the limit and spend the API keys
  if (!usage || typeof usage.used !== 'number' || typeof usage.cap !== 'number') {
    return jsonResponse({ error: 'Jarvis couldn\u2019t check your usage right now. Please try again in a moment.' }, 503);
  }
  if (usage.used >= usage.cap) {
    return jsonResponse(
      { error: 'You\u2019ve used your Jarvis limit for these 5 hours.', limit: true, resetsAt: usage.resets_at ?? null },
      429,
    );
  }

  const audio = body?.audio;
  const mimeType = typeof body?.mimeType === 'string' ? body.mimeType : 'audio/m4a';
  const extension = SUPPORTED_AUDIO_TYPES[mimeType];
  if (
    typeof audio !== 'string' ||
    audio.length === 0 ||
    audio.length > MAX_AUDIO_BASE64_LENGTH ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(audio) ||
    !extension
  ) {
    return jsonResponse({ error: 'Send a voice recording of a few minutes or less.' }, 400);
  }
  const language =
    typeof body?.language === 'string' && /^[a-z]{2}$/.test(body.language) ? body.language : null;

  let audioBytes: Uint8Array;
  try {
    audioBytes = decodeBase64(audio);
  } catch {
    return jsonResponse({ error: 'The voice recording could not be read.' }, 400);
  }

  const form = new FormData();
  form.append('file', new Blob([audioBytes], { type: mimeType }), `voice.${extension}`);
  form.append('model', 'whisper-large-v3-turbo');
  // verbose_json also reports the recording's length, which is what counts toward the budget
  form.append('response_format', 'verbose_json');
  form.append('temperature', '0');
  if (language) form.append('language', language);

  try {
    const groqResponse = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    const result = await groqResponse.json().catch(() => null);
    if (!groqResponse.ok) {
      const message =
        groqResponse.status === 429
          ? 'Voice transcription is busy right now. Please try again shortly.'
          : typeof result?.error?.message === 'string'
            ? result.error.message.slice(0, 360)
            : 'Jarvis could not transcribe that recording. Please try again.';
      return jsonResponse({ error: message }, groqResponse.status === 429 ? 429 : 502);
    }

    const text = typeof result?.text === 'string' ? result.text.trim() : '';
    // the length Whisper reports, or about 8 KB of compressed audio per second when it doesn't
    const seconds = typeof result?.duration === 'number' ? result.duration : audioBytes.length / 8_000;
    await fetch(`${supabaseUrl}/rest/v1/rpc/jarvis_add_usage`, {
      method: 'POST',
      headers: rpcHeaders,
      body: JSON.stringify({ p_tokens: Math.max(1, Math.round(seconds * AUDIO_TOKENS_PER_SECOND)) }),
    }).catch(() => undefined);
    return jsonResponse({ text });
  } catch {
    return jsonResponse({ error: 'Jarvis could not reach the transcription service. Please try again.' }, 502);
  }
});
