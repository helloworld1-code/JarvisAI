import nodemailer from 'nodemailer';

import { env } from '../env.js';

/**
 * Sign-up confirmation and password reset emails. In development they go to Mailpit (http://localhost:8025), which
 * catches everything; in production SMTP_* points at a real sender (Gmail, Resend, ...).
 */
const transport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  auth: env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
});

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
  void transport
    .sendMail({ from: env.MAIL_FROM, to, subject, text: `${intro}\n\n${buttonText}: ${url}`, html })
    .catch((error: unknown) => console.error('Email could not be sent:', error instanceof Error ? error.message : error));
}
