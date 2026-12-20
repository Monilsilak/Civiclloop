import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

const transport = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : null;

/** In-memory outbox, used only by automated tests. */
export const outbox = [];

async function send(to, subject, text) {
  if (env.isTest) return void outbox.push({ to, subject, text });
  if (transport) return void (await transport.sendMail({ from: env.MAIL_FROM, to, subject, text }));
  if (env.isProd) return logger.warn({ subject }, 'SMTP is not configured; email was not sent');
  logger.info(`\n----- DEV EMAIL (SMTP not configured) -----\nTo: ${to}\nSubject: ${subject}\n${text}\n-------------------------------------------`);
}

// Delivery runs in the background: a mail outage must not fail the request,
// and response time must not reveal whether an address is registered.
function queue(...args) {
  send(...args).catch((err) => logger.error({ err: err.message }, 'Email delivery failed'));
}

// Tokens travel in the URL fragment, which browsers do not send to servers or in Referer headers.
export const sendVerificationEmail = (to, token) =>
  queue(to, 'Verify your CivicLoop email', `Confirm your email address (valid for 24 hours):\n${env.APP_URL}/verify-email#token=${token}`);

export const sendNotificationEmail = (to, message, complaintId) =>
  queue(to, 'CivicLoop update', `${message}\n${env.APP_URL}/app/complaints/${complaintId}`);

export const sendPasswordResetEmail = (to, token) =>
  queue(to, 'Reset your CivicLoop password', `Choose a new password (valid for 30 minutes):\n${env.APP_URL}/reset-password#token=${token}\n\nIgnore this email if you did not request it.`);
