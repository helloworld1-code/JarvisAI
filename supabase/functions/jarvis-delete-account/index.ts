import 'jsr:@supabase/functions-js/edge-runtime.d.ts';

/**
 * Deletes the signed-in user's JarvisAI account for good: their profile photos in storage, then the user itself.
 * Deleting the user removes everything else through the database's "on delete cascade" rules: chats and messages,
 * projects, saved replies, profile and usage. Needs Supabase's secret (admin) key, which only exists here on the
 * server, never in the app. The caller can only ever delete their own account: the id comes from their session.
 */

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

/** The project's admin key: a new-style secret key when there is one, else the legacy service_role key */
function adminKey(): string | null {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    if (typeof keys.default === 'string' && keys.default) return keys.default;
  } catch {
    // fall through to the legacy key
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? null;
}

/** New secret keys go in the apikey header only; legacy service_role keys (JWTs) also as the bearer token */
function adminHeaders(key: string): Record<string, string> {
  return key.startsWith('sb_secret_') ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Use POST to delete your account.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const key = adminKey();
  const authorization = request.headers.get('Authorization');
  const publishableKey = request.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !key) return jsonResponse({ error: 'Account deletion is not configured on the server.' }, 503);
  if (!authorization?.startsWith('Bearer ') || !publishableKey) return jsonResponse({ error: 'Sign in to delete your account.' }, 401);

  // an explicit confirmation from the app, so a stray request can't delete an account
  const body = (await request.json().catch(() => null)) as { confirm?: unknown } | null;
  if (body?.confirm !== 'DELETE') return jsonResponse({ error: 'Confirm that you want to delete your account.' }, 400);

  // who is asking: the account to delete always comes from the caller's own session
  const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { Authorization: authorization, apikey: publishableKey } });
  if (!userResponse.ok) return jsonResponse({ error: 'Your session has expired. Sign in again, then delete your account.' }, 401);
  const user = (await userResponse.json()) as { id?: unknown };
  if (typeof user.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(user.id)) return jsonResponse({ error: 'Could not identify your account.' }, 400);
  const userId = user.id;
  const admin = adminHeaders(key);

  try {
    // 1. profile photos (stored as <user id>/<file> in the private profile-media bucket)
    const listed = await fetch(`${supabaseUrl}/storage/v1/object/list/profile-media`, {
      method: 'POST',
      headers: { ...admin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: `${userId}/`, limit: 1000 }),
    });
    if (listed.ok) {
      const files = ((await listed.json()) as { name?: string }[]).map((file) => file.name).filter(Boolean);
      if (files.length > 0) {
        await fetch(`${supabaseUrl}/storage/v1/object/profile-media`, {
          method: 'DELETE',
          headers: { ...admin, 'Content-Type': 'application/json' },
          body: JSON.stringify({ prefixes: files.map((name) => `${userId}/${name}`) }),
        });
      }
    }

    // 2. the user; everything else in the database goes with it
    const deleted = await fetch(`${supabaseUrl}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: admin });
    if (!deleted.ok) {
      return jsonResponse({ error: 'Your account could not be deleted right now. Please try again.' }, 502);
    }
    return jsonResponse({ deleted: true });
  } catch {
    return jsonResponse({ error: 'Jarvis could not reach the server. Check your connection and try again.' }, 502);
  }
});
