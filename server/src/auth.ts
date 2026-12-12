import { expo } from '@better-auth/expo';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { captcha } from 'better-auth/plugins';

import { env, isProduction } from './env.js';
import { CLIENT_IP_HEADER } from './lib/client-ip.js';
import { desktopSignIn } from './lib/desktop-signin.js';
import { sendLinkEmail } from './lib/mailer.js';
import { prisma } from './lib/prisma.js';

/** Same rule as the app (src/lib/password-rules.ts): 8+ characters with a lowercase letter, an uppercase letter and a number */
function passwordProblem(password: unknown): string | null {
  if (typeof password !== 'string') return null;
  if (password.length < 8) return 'Use at least 8 characters.';
  if (password.length > 128) return 'Use 128 characters or fewer.';
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Use a lowercase letter, an uppercase letter and a number.';
  }
  return null;
}

const google =
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
    : {};

// GitHub asks for the public profile and the email list (to find a confirmed email even when it's hidden)
const github =
  env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET
    ? { github: { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET } }
    : {};

if (isProduction && !env.REQUIRE_EMAIL_VERIFICATION) {
  throw new Error('REQUIRE_EMAIL_VERIFICATION must stay on in production.');
}

export const auth = betterAuth({
  appName: 'JarvisAI',
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: prismaAdapter(prisma, { provider: 'postgresql', transaction: true }),

  // who may call sign-in: the web app's addresses and the phone app's link scheme
  trustedOrigins: [
    ...env.APP_ORIGINS,
    `${env.APP_SCHEME}://`,
    `${env.APP_SCHEME}://*`,
    // Expo Go during development only, and only the exact addresses listed (any exp:// address would let someone on
    // the same network receive sign-in links)
    ...(isProduction ? [] : env.EXPO_GO_ORIGINS.flatMap((origin) => [origin, `${origin}/**`])),
  ],

  emailAndPassword: {
    enabled: true,
    // on for launch; REQUIRE_EMAIL_VERIFICATION=false in development signs new accounts straight in
    requireEmailVerification: env.REQUIRE_EMAIL_VERIFICATION,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      sendLinkEmail(user.email, 'Reset your JarvisAI password', 'Someone asked to reset the password for your JarvisAI account.', 'Choose a new password', url);
    },
  },
  emailVerification: {
    sendOnSignUp: env.REQUIRE_EMAIL_VERIFICATION,
    // trying to sign in before confirming sends a fresh link
    sendOnSignIn: env.REQUIRE_EMAIL_VERIFICATION,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      sendLinkEmail(user.email, 'Confirm your JarvisAI account', 'Welcome to JarvisAI. Confirm your email to finish creating your account.', 'Confirm email', url);
    },
  },

  // Google and GitHub each turn on only when their keys are in the environment
  socialProviders: { ...google, ...github },
  // Signing in with Google joins the existing JarvisAI account that has the same email (Google confirms emails).
  // GitHub isn't trusted outright: it joins an existing account only when GitHub reports that email as confirmed,
  // and a GitHub account with no confirmed email can't take over anyone's JarvisAI account.
  account: {
    accountLinking: { enabled: true, trustedProviders: ['google'] },
  },

  // the Terms of Use and Privacy Policy version each person agreed to; only the server sets these
  user: {
    additionalFields: {
      agreementVersion: { type: 'number', required: false, input: false },
      agreedAt: { type: 'date', required: false, input: false },
    },
  },
  databaseHooks: {
    user: {
      create: {
        // email sign-ups agree on the create-account screen (checked in the hook below); Google and GitHub sign-ups agree in
        // the app right after their first sign-in (POST /api/me/agreement)
        before: async (user, ctx) => {
          const agreement = (ctx?.body as { agreement?: unknown } | undefined)?.agreement;
          if (ctx?.path !== '/sign-up/email' || agreement !== env.AGREEMENT_VERSION) return { data: user };
          return { data: { ...user, agreementVersion: env.AGREEMENT_VERSION, agreedAt: new Date() } };
        },
      },
    },
  },

  plugins: [
    // phone app support: sessions in secure storage and links back into the app
    expo(),
    // the Mac and Windows apps sign in through your normal browser (Google won't sign in inside an app's web view)
    desktopSignIn(),
    // Cloudflare Turnstile on sign up, sign in, password reset and confirmation-email requests (token in the
    // x-captcha-response header). The app never calls /send-verification-email itself (signing in resends the link),
    // so the check there only stops scripts from mailing people over and over.
    ...(env.TURNSTILE_SECRET_KEY
      ? [
          captcha({
            provider: 'cloudflare-turnstile',
            secretKey: env.TURNSTILE_SECRET_KEY,
            endpoints: ['/sign-up/email', '/sign-in/email', '/request-password-reset', '/send-verification-email'],
          }),
        ]
      : []),
  ],

  // the password rule, and agreeing to the Terms for email sign-up, checked on the server whatever the app sends
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== '/sign-up/email' && ctx.path !== '/reset-password' && ctx.path !== '/change-password') return;
      const body = ctx.body as { password?: unknown; newPassword?: unknown; agreement?: unknown } | undefined;
      const problem = passwordProblem(body?.password ?? body?.newPassword);
      if (problem) throw new APIError('BAD_REQUEST', { message: problem });
      if (ctx.path === '/sign-up/email' && body?.agreement !== env.AGREEMENT_VERSION) {
        throw new APIError('BAD_REQUEST', { message: 'Agree to the Terms of Use and Privacy Policy to create an account.' });
      }
    }),
  },

  // slows down password guessing and email spam
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    customRules: {
      '/sign-in/email': { window: 60, max: 5 },
      '/sign-up/email': { window: 60, max: 3 },
      '/request-password-reset': { window: 300, max: 3 },
      '/send-verification-email': { window: 300, max: 3 },
      // Settings → Account → Change password: slows down guessing the current password
      '/change-password': { window: 60, max: 5 },
    },
  },

  advanced: {
    // the caller's address comes only from the header the API sets itself (see lib/client-ip.ts)
    ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    useSecureCookies: isProduction,
    // only http-only cookies hold the session on the web, so page scripts can't read it
    defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure: isProduction },
  },
});
