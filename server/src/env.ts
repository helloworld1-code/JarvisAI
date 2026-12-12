import 'dotenv/config';
import { z } from 'zod';

/**
 * Every setting the API reads, checked once at startup: a missing or malformed value stops the server with a clear
 * message instead of failing later on some request. Values come from server/.env (see .env.example) or, in Docker,
 * from docker-compose.yml.
 */
const list = z
  .string()
  .default('')
  .transform((value) => value.split(',').map((item) => item.trim()).filter(Boolean));
const optional = z
  .string()
  .optional()
  .transform((value) => (value?.trim() ? value.trim() : undefined));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),

  DATABASE_URL: z.string().startsWith('postgresql://'),

  // the API's own public address, e.g. http://localhost:4000 or https://api.example.com
  BETTER_AUTH_URL: z.url(),
  // signs sessions and tokens; at least 32 random characters (openssl rand -base64 32)
  BETTER_AUTH_SECRET: z.string().min(32),
  // web addresses allowed to call the API with cookies, e.g. http://localhost:8081,https://jarvisai.expo.app
  APP_ORIGINS: list,
  // the phone app's link scheme from app.json (expo.scheme)
  APP_SCHEME: z.string().regex(/^[a-z][a-z0-9+.-]*$/).default('jarvismobile'),
  // development only: the exact Expo Go addresses allowed for sign-in links, e.g. exp://192.168.1.20:8081
  EXPO_GO_ORIGINS: list,
  // behind a hosting proxy: the header it sets with the caller's address (e.g. cf-connecting-ip); empty = direct
  TRUSTED_CLIENT_IP_HEADER: optional.transform((value) => value?.toLowerCase()),
  // production: the web app forwards /api/* to this server and signs each request with this shared secret (at least
  // 32 characters). When set, only requests carrying it are served (plus /health), and the caller's address is read
  // from the web app's forwarded header.
  PROXY_SECRET: optional.refine((value) => !value || value.length >= 32, 'PROXY_SECRET needs at least 32 characters'),

  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: optional,
  SMTP_PASS: optional,
  // inside Docker, "localhost" in SMTP_HOST means this service instead (Mailpit)
  SMTP_LOCALHOST_ALIAS: optional,
  MAIL_FROM: z.string().default('JarvisAI <no-reply@jarvisai.local>'),
  // production on hosts that block SMTP (Render's free plan): send through Brevo's web API instead (free, 300 a day)
  // pasted keys sometimes keep quote marks or a "key=" prefix; Brevo then answers "Key not found"
  BREVO_API_KEY: optional.transform((value) => value?.replace(/^(?:BREVO_API_KEY\s*=\s*)?["']?|["']?$/g, '') || undefined),
  // new accounts must confirm their email before signing in; switch off only for development
  REQUIRE_EMAIL_VERIFICATION: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),

  S3_ENDPOINT: z.url().default('http://localhost:9000'),
  // the address phones and browsers use for signed photo links (differs from S3_ENDPOINT inside Docker)
  S3_PUBLIC_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('profile-media'),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),

  // AI providers; keys never leave the server
  OPENROUTER_API_KEY: optional,
  GROQ_API_KEY: optional,
  // provider addresses (changed only to point tests at a fake AI service)
  OPENROUTER_BASE_URL: z.url().default('https://openrouter.ai/api/v1'),
  GROQ_BASE_URL: z.url().default('https://api.groq.com/openai/v1'),
  // tokens each user may use per 5 hours
  USAGE_CAP: z.coerce.number().int().positive().default(200_000),
  // tokens each user may use per rolling week (defaults to 10 times the 5-hour budget)
  USAGE_WEEKLY_CAP: z.coerce.number().int().positive().optional(),
  // AI requests per day (UTC) for everyone together, so the free plans' daily allowance isn't used up by one person
  // (OpenRouter's free models allow 50 a day, or 1,000 once the account has bought $10 of credits)
  AI_DAILY_LIMIT: z.coerce.number().int().positive().default(1_000),
  // AI requests per day (UTC) for one person
  AI_USER_DAILY_LIMIT: z.coerce.number().int().positive().default(100),
  // the current Terms of Use and Privacy Policy version (AGREEMENT_VERSION in the app's agreement-sheet.tsx)
  AGREEMENT_VERSION: z.coerce.number().int().positive().default(2),

  // optional sign-in extras: each turns on only when its keys are set
  TURNSTILE_SECRET_KEY: optional,
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  GITHUB_CLIENT_ID: optional,
  GITHUB_CLIENT_SECRET: optional,
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const problems = parsed.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`).join('\n');
  // names only, never values
  console.error(`JarvisAI API settings are missing or invalid:\n${problems}\nSee server/.env.example.`);
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
