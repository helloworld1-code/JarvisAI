import nodemailer from 'nodemailer';

import { env } from '../env.js';

/**
 * Sign-up confirmation and password reset emails. In development they go to Mailpit (http://localhost:8025), which
 * catches everything; in production SMTP_* points at a real sender (Gmail, ...), or BREVO_API_KEY sends through
 * Brevo's web API on hosts that block SMTP.
 */
const host = env.SMTP_HOST === 'localhost' && env.SMTP_LOCALHOST_ALIAS ? env.SMTP_LOCALHOST_ALIAS : env.SMTP_HOST;
const isLocal = host === 'localhost' || host === env.SMTP_LOCALHOST_ALIAS;

const transport = nodemailer.createTransport({
  host,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  auth: env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
});

/** "Name <address>" or "address" → Brevo's sender object */
function parseSender(from: string) {
  const match = /^(.*)<([^>]+)>\s*$/.exec(from);
  return match ? { name: match[1]!.trim().replace(/^"|"$/g, ''), email: match[2]!.trim() } : { email: from.trim() };
}

/** Sends through Brevo's web API (HTTPS), for hosts that block SMTP */
async function sendWithBrevo(message: { to: string; subject: string; text: string; html: string }) {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY!, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: parseSender(env.MAIL_FROM),
      to: [{ email: message.to }],
      subject: message.subject,
      textContent: message.text,
      htmlContent: message.html,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    // Brevo's reason (e.g. "Key not found", "unrecognised IP address"); it never repeats the key
    const reason = await (response.json() as Promise<{ code?: string; message?: string }>)
      .then((body) => [body.code, body.message].filter(Boolean).join(': '))
      .catch(() => '');
    throw new Error(`Brevo answered ${response.status}${reason ? ` (${reason.slice(0, 200)})` : ''}`);
  }
}

/** Checks the email settings once at startup and says where email goes (never prints the password) */
export function checkEmail() {
  if (env.BREVO_API_KEY) {
    // says what kind of key it is (API keys start with xkeysib-, SMTP keys with xsmtpsib-), never the key itself
    const kind = env.BREVO_API_KEY.startsWith('xkeysib-')
      ? 'an API key'
      : env.BREVO_API_KEY.startsWith('xsmtpsib-')
        ? 'an SMTP key, which the web API refuses; make an API key under SMTP & API → API Keys'
        : `not a Brevo API key (it should start with xkeysib-; this one is ${env.BREVO_API_KEY.length} characters)`;
    console.log(`Email: sending through Brevo's web API as ${parseSender(env.MAIL_FROM).email}; BREVO_API_KEY is ${kind}.`);
    return;
  }
  if (!isLocal && (!env.SMTP_USER || !env.SMTP_PASS)) {
    console.warn(`Email: ${host} needs SMTP_USER and SMTP_PASS in server/.env; emails can't be sent until they're set.`);
    return;
  }
  // a few tries: right after a container starts, its network can take a moment
  const attempt = (triesLeft: number) =>
    transport
      .verify()
      .then(() => console.log(`Email: sending through ${host}${isLocal ? ' (Mailpit, http://localhost:8025)' : ''}.`))
      .catch((error: unknown) => {
        if (triesLeft > 1) return void setTimeout(() => attempt(triesLeft - 1), 5_000);
        console.error(`Email: ${host} refused the connection or sign-in:`, error instanceof Error ? error.message : error);
      });
  attempt(4);
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** A short email with one button. Sending happens in the background so response timing never reveals an account. */
export function sendLinkEmail(to: string, subject: string, intro: string, buttonText: string, url: string) {
  const html = `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;padding:24px;color:#1E1C19">
<h2 style="margin:0 0 12px">${escapeHtml(subject)}</h2>
<p style="line-height:1.5">${escapeHtml(intro)}</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#1E1C19;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none">${escapeHtml(buttonText)}</a></p>
<p style="color:#605A52;font-size:13px">If you didn't ask for this, you can ignore this email.</p>
</div>`;
  const text = `${intro}\n\n${buttonText}: ${url}`;
  const sending = env.BREVO_API_KEY
    ? sendWithBrevo({ to, subject, text, html })
    : transport.sendMail({ from: env.MAIL_FROM, to, subject, text, html });
  void sending.catch((error: unknown) => console.error('Email could not be sent:', error instanceof Error ? error.message : error));
}
