# JarvisAI backend: Supabase → Prisma + Docker

Status (2026-12-05): **live at https://jarvisai.expo.app.** The app no longer uses Supabase at all: sign-in, chats, projects, Library, profile, photos, chat, voice, usage and delete account all go to `server/`. Both halves were checked on 2026-12-05 and run the latest commit (`c0f2f81`, 2026-12-03):

- **Server:** the Render web service `jarvisai-api`, which deploys on its own on every push to `main`. It is on Render's free plan, so it sleeps when idle and the first request after a quiet spell can take up to about a minute.
- **Website:** EAS Hosting at jarvisai.expo.app. It forwards `/api/*` and `/health` to the server (`src/lib/server/forward-to-api.ts`), so sign-in cookies stay on the site; with `PROXY_SECRET` set, the server only answers requests the website forwards. The website does **not** deploy on push: it is redeployed by hand after each change.
- **Email:** Brevo's web API, since Render's free plan blocks SMTP.

Still to check on the live site: web search in a real chat (added 2026-12-03), photo upload, and the app on a phone.

Progress:
- [x] Phase 1: `docker-compose.yml` (Postgres, RustFS for photos, Mailpit, API), `server/` (Hono, Prisma 7.10.1, Better Auth 1.7.29), Dockerfile with a package cache, settings checked at startup, security headers, strict CORS, request size limit, `/health`. MinIO was replaced by **RustFS** because MinIO stopped publishing free Docker images; the S3 code is the same.
- [x] Phase 2: schema with Better Auth's tables (matches its generator) and the six JarvisAI tables; first migration `20261129132810_init` applied.
- [x] Phase 3: email and password with confirmation, password reset, your password rule on the server, rate limits, http-only session cookies, Turnstile, Google sign-in (on when its keys are set). Callers can't fake their address to dodge rate limits: the API sets it itself (`server/src/lib/client-ip.ts`).
- [x] Phase 4: chats, projects, saved replies, profile and photos (`server/src/routes/`). The server names and checks every photo (real JPEG, PNG or WebP, up to 5 MB) and links it to the profile itself.
- [x] Phase 5: chat (streaming in the same format as before), voice, the 5-hour usage cap and delete account (`server/src/routes/ai.ts`, `account.ts`). Added on top of the old functions: per-user request limits, at most two replies streaming at once, Stop cancels the provider request, a stopped reply still counts toward usage, photos no longer overcount in the token estimate, and provider error text stays in the server log.
- [x] The app's connection check no longer pings Supabase (that was the stream of `rest/v1 … 401` console errors); it will check this server's `/health` once the app points at it.
- [x] Phase 6 (app): `src/lib/auth-client.ts` (Better Auth; sessions in http-only cookies on the web, secure storage on phones), `src/lib/api.ts`, all data and AI calls moved over, Supabase package and code removed. Google sits below the main button and its link on Sign in and Create account. Everyone agrees to the current Terms: email sign-ups while creating the account, Google sign-ups right after their first sign-in (declining removes the new account). Privacy Policy and Terms no longer name Supabase.
- [x] Sign-in buttons: `src/components/auth/social-buttons.tsx` with Google's official "G" and GitHub's mark before their names (GitHub shows once the server has its keys); they go on the sign-in and create-account screens (desktop and mobile) in phase 6.
- Checks (from `server/`, with the stack running): `npm run check:auth` (26: sign-up, confirmation email, sign-in, reset, headers, origins, size and rate limits), `npm run check:data` (30: every data route, and that one account can't see, change or delete another's data) and `npm run check:ai` (30: chat, streaming, Stop, fallback, limits, voice, cap and delete account, against a fake AI service so no credits are spent). All pass.

## Goal

Run JarvisAI's backend as our own server: a Node API that uses Prisma to talk to Postgres, packaged with Docker. Build and test it in Docker on your Mac first, then run the same containers on an always-on host at launch.

## What Supabase does today, and what replaces it

| Today (Supabase) | Used by | New version |
|---|---|---|
| Auth: sign up, sign in, sign out, sessions, email confirmation, password reset | 10 screens and libraries (`login`, `register`, `forgot-password`, `reset-password`, `auth-callback`, `_layout`, `settings`, `account-menu`, ...) | **Better Auth** inside the API server, storing users and sessions in Postgres through Prisma. Its Expo plugin keeps the session in secure storage on phones and in cookies on the web. |
| 6 tables with row-level security: `profiles`, `chat_conversations`, `chat_messages`, `chat_projects`, `saved_replies`, `usage_windows` | `chat-history`, `chat-projects`, `saved-replies`, `profile`, `usage` | Same tables as a **Prisma schema**. The rule "you only see your own rows" moves into the API: every query is filtered by the signed-in user's id. |
| `jarvis_my_usage` / `jarvis_add_usage` (5-hour token cap) | `usage.ts`, chat and voice functions | One small usage module in the API (same 200,000 tokens per 5 hours). |
| Storage bucket `profile-media` (photo and cover) | `profile.ts` | **RustFS** in Docker on your Mac (S3-compatible). At launch it becomes Cloudflare R2 or S3 with no code change. Photos served through short-lived signed links, as now. |
| Edge function `jarvis-chat` (410 lines: OpenRouter and Groq, streaming NDJSON, thinking, usage) | `jarvis-chat.ts` | `POST /api/chat`, same streaming format, so the app's streaming code barely changes. |
| Edge function `jarvis-transcribe` (Groq Whisper, usage) | `jarvis-voice.ts` | `POST /api/transcribe` |
| Edge function `jarvis-delete-account` | `account.ts` | `DELETE /api/me`: deletes the user, their rows and their photos. |
| Auth emails (confirm, reset) | sign up, forgot password | Better Auth sends them through any SMTP server. On your Mac, **Mailpit** in Docker catches every email so you can open the links without a real mailbox. At launch: Gmail or Resend. |
| CAPTCHA (Attack Protection) | sign in, sign up, reset | Better Auth's captcha plugin with **Cloudflare Turnstile** (the Turnstile code built today stays). |

## Architecture

```
Phone app / web app (Expo)
        │  HTTPS, session cookie or bearer token
        ▼
API server (Node + TypeScript, Hono, Docker)
  ├─ /api/auth/*  Better Auth
  ├─ /api/...     chats, projects, saved replies, profile, usage, chat, transcribe, delete account
  ├─ Prisma ──────► Postgres (Docker)
  ├─ S3 client ───► RustFS (Docker) for photos
  └─ SMTP ────────► Mailpit (Docker, dev) / Gmail or Resend (launch)
OpenRouter + Groq keys live only in the server's environment, never in the app.
```

New code lives in a `server/` folder in this repo (outside `src/app`). One `docker-compose.yml` starts Postgres, RustFS, Mailpit and the API with `docker compose up`.

## API

| Method and path | Does |
|---|---|
| `/api/auth/*` | Sign up, sign in, sign out, session, verify email, forgot and reset password (Better Auth) |
| `GET /api/me` · `PATCH /api/me` | Profile: name, details, photo and cover paths |
| `POST /api/me/media` · `GET /api/me/media/:kind` | Upload a photo or cover; get a short-lived link to it |
| `DELETE /api/me` | Delete the account and everything in it |
| `GET /api/conversations` · `PUT /api/conversations/:id` · `DELETE /api/conversations/:id` | Chat history (with messages), sync, delete |
| `GET /api/projects` · `PUT /api/projects/:id` · `DELETE /api/projects/:id` | Projects |
| `GET /api/saved-replies` · `POST /api/saved-replies` · `DELETE /api/saved-replies/:id` | Library |
| `GET /api/usage` | Usage left and reset time |
| `POST /api/chat` | Streamed reply (same NDJSON as today) |
| `POST /api/transcribe` | Voice to text |

## Phases

1. **Local stack.** `docker-compose.yml` with Postgres, RustFS and Mailpit, plus the `server/` project (Hono, Prisma, Better Auth), a health check, and `.env.example` for the server. You run `docker compose up` once Docker Desktop is installed.
2. **Database.** Prisma schema for the six tables plus Better Auth's tables, and the first migration.
3. **Auth.** Better Auth with email and password, email confirmation, password reset and the same password rule (8+ characters, upper, lower, number). Expo client set up in the app.
4. **Data endpoints.** Conversations, projects, saved replies, profile and photos, with ownership checks on every one, plus tests that one user can't read or change another's rows.
5. **AI endpoints.** Port chat streaming, transcription, the usage cap and delete account from the edge functions.
6. **App switch.** Replace `src/lib/supabase.ts` with an API client and update the ~20 files that use it. The screens stay the same.
7. **Security pass.** Rate limits on sign-in and AI routes, request size limits, CORS limited to the app's addresses, secure cookies, Turnstile, secrets only in server env, and a dependency audit.
8. **Test end to end** on web and in a development build: sign up → confirm email in Mailpit → chat → voice → photos → usage cap → reset password → delete account. Typecheck and lint.
9. **Launch** (done 2026-12-03 on Render and EAS Hosting; see the status at the top): pick an always-on host, a production database, R2 or S3 for photos and a real email sender, deploy the containers, point the app at them, then retire Supabase.

## Security requirements (from the outside security report and your "no leaks" rule)

Done now, on the web app:
- **Content-Security-Policy** in release builds (`src/app/+html.tsx`): scripts only from the site itself (plus Turnstile), Expo's one inline script allowed by its exact hash, no plugins, network calls only to Jarvis's own servers. Tested on a production build: the page loads with a clean console, and an injected inline script, an outside script and a tracking image were all blocked.
- **No referrer** sent to other sites.
- **Console:** release builds print no warnings or error details (`src/lib/dev-log.ts`).
- **Replies can't inject anything:** raw HTML in a reply shows as text, images in replies are never loaded (no tracking pixels or data leaks), and links open only after a confirmation and only for http, https and mailto.

Built into the new server:
- **Only signed-in users** reach chat, voice and data routes; every query is filtered by the caller's user id. Tests will prove one user can't read or change another's rows (the same check passed on Supabase: 0 of the other account's rows visible).
- **Sessions in http-only cookies on the web** (page scripts can't read them) and secure storage on phones. This fixes the report's "tokens in localStorage" point.
- **Security headers** on every API response: no framing, no content sniffing, no referrer, HSTS in production. For the web app, the host must also send `X-Frame-Options: DENY` / `frame-ancestors 'none'`, `X-Content-Type-Options`, `Referrer-Policy` and a `Permissions-Policy` limiting the microphone to this site (phase 9).
- **Rate limits:** sign-in 5 per minute, sign-up 3 per minute, reset and verification emails 3 per 5 minutes, plus the 5-hour token budget on AI routes. If the usage check can't be read, the AI routes refuse instead of answering without a limit.
- **Turnstile** on sign up, sign in and password reset.
- **Errors:** clients get short generic messages; details stay in server logs. Settings are checked at startup and only names, never values, are printed.
- **Prompt injection:** the system prompt is treated as not secret (it holds no keys or private data), models can't fetch links or call tools, and replies can't load images. So a hijacked reply has nothing to steal and no way to send anything out.
- **Health check** replaces the connectivity checker that spammed `rest/v1` 401 errors in the console.

## What you give up, and what you get

- **Lose:** Supabase's dashboard, its built-in daily database protections, managed backups, and auth emails that work with no setup. All of these become our job (backups get a script in phase 9).
- **Gain:** no Supabase plan limits, full control of the code and data, and the backend runs anywhere Docker runs.
- **Cost:** free on your Mac. At launch you pay a host for an always-on server and database; small apps typically cost a few dollars to about $20 a month, depending on the host.

## Decisions already made

- **Sign-in:** Better Auth, with email and password plus Google and GitHub (Apple at App Store time: it needs the $99/year developer account and a real https address). **Data:** start fresh, since the app isn't launched (old Supabase accounts and chats are not copied). **CAPTCHA:** Cloudflare Turnstile.
- **Development:** Docker Desktop on your Mac. **Launch host:** Render for the server, EAS Hosting for the website.

## Risks

- Biggest change in the project so far. Each phase ends with a check, so problems surface early.
- Better Auth and Prisma releases change quickly. I'll read their current docs before each phase instead of relying on memory.
- Your Mac is never the production server: users can't reach it, and it sleeps.

## What you need to do

- Install Docker Desktop (https://www.docker.com/products/docker-desktop/) and open it once.
- Later, for launch: choose the host and create the email sender and Turnstile keys.
