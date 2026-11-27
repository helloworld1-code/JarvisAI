export type AuthFailure = { error: string; status: number };

// Confirms the caller holds a valid Supabase user session, so only signed-in
// Jarvis users can spend the server-side API keys. Returns null when allowed.
export async function requireUser(request: Request): Promise<AuthFailure | null> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  // Prefer the publishable key the app sent; legacy anon keys may be disabled.
  const supabaseAnonKey = request.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY');
  const authorization = request.headers.get('Authorization');
  if (!supabaseUrl || !supabaseAnonKey || !authorization?.startsWith('Bearer ')) {
    return { error: 'Sign in to Jarvis to continue.', status: 401 };
  }

  try {
    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { Authorization: authorization, apikey: supabaseAnonKey },
    });
    if (!userResponse.ok) {
      return { error: 'Your session has expired. Sign in again.', status: 401 };
    }
  } catch {
    return { error: 'Jarvis could not verify your session. Please try again.', status: 502 };
  }
  return null;
}
