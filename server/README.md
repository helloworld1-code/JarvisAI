# JarvisAI API

The backend for JarvisAI: Hono + Prisma 7 + Better Auth, with Postgres, RustFS (photo storage) and Mailpit (catches
emails) in Docker. The full plan and security checklist are in `../docs/backend-migration-plan.md`.

## First time

1. Install and open Docker Desktop.
2. `cp .env.example .env` and fill it in: a `BETTER_AUTH_SECRET` (`openssl rand -base64 36`), and your OpenRouter and
   Groq keys for real replies. Google sign-in, GitHub sign-in and Turnstile turn on only when their keys are set.
   For GitHub, create an OAuth App (GitHub → Settings → Developer settings → OAuth Apps) with the callback URL
   `http://localhost:4000/api/auth/callback/github`; launch needs a second OAuth App with the live API's address.
3. From the repo root: `docker compose up -d --build`

## Everyday

| What | Command (from the repo root unless noted) |
|---|---|
| Start everything | `docker compose up -d` |
| Stop everything (data is kept) | `docker compose down` |
| API logs | `docker compose logs -f api` |
| Rebuild after code changes | `docker compose up -d --build api` |
| Run the API on the Mac instead (faster while coding; stop the `api` container first) | `npm run dev` in `server/` |
| New database change | edit `prisma/schema.prisma`, then `npx prisma migrate dev --name what-changed` in `server/` |

Addresses: API http://localhost:4000 (`/health`), emails http://localhost:8025, photo storage console
http://localhost:9001.

## Checks

With the stack running, from `server/` (each makes throwaway accounts and deletes them afterwards):

- `npm run check:auth`: sign-up, email confirmation, sign-in, password reset, security headers, origins, size and rate limits
- `npm run check:data`: chats, projects, Library, profile and photos, and that accounts can't touch each other's data
- `npm run check:ai`: chat, streaming, Stop, fallback, limits, voice, the 5-hour cap and delete account, against a fake AI
  service (no credits spent)
