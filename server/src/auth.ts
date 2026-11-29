import { expo } from '@better-auth/expo';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { captcha } from 'better-auth/plugins';

import { env, isProduction } from './env.js';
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
const facebook =
  env.FACEBOOK_CLIENT_ID && env.FACEBOOK_CLIENT_SECRET
    ? { facebook: { clientId: env.FACEBOOK_CLIENT_ID, clientSecret: env.FACEBOOK_CLIENT_SECRET } }
    : {};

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
    // Expo Go during development only
    ...(isProduction ? [] : ['exp://', 'exp://**']),
  ],

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      sendLinkEmail(user.email, 'Reset your JarvisAI password', 'Someone asked to reset the password for your JarvisAI account.', 'Choose a new password', url);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      sendLinkEmail(user.email, 'Confirm your JarvisAI account', 'Welcome to JarvisAI. Confirm your email to finish creating your account.', 'Confirm email', url);
    },
  },

  // Google and Facebook turn on only when their keys are in the environment
  socialProviders: { ...google, ...facebook },

  plugins: [
    // phone app support: sessions in secure storage and links back into the app
    expo(),
    // Cloudflare Turnstile on sign up, sign in and password reset requests (token in the x-captcha-response header)
    ...(env.TURNSTILE_SECRET_KEY ? [captcha({ provider: 'cloudflare-turnstile', secretKey: env.TURNSTILE_SECRET_KEY })] : []),
  ],

  // the password rule, checked on the server whatever the app sends
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== '/sign-up/email' && ctx.path !== '/reset-password' && ctx.path !== '/change-password') return;
      const body = ctx.body as { password?: unknown; newPassword?: unknown } | undefined;
      const problem = passwordProblem(body?.password ?? body?.newPassword);
      if (problem) throw new APIError('BAD_REQUEST', { message: problem });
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
    },
  },

  advanced: {
    useSecureCookies: isProduction,
    // only http-only cookies hold the session on the web, so page scripts can't read it
    defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure: isProduction },
  },
});
