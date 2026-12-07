'use strict';

const nodemailer = require('nodemailer');
const { config } = require('../config/env');

/**
 * Transactional email.
 *
 * Credentials come from the environment only. The previous file carried literal
 * Mailtrap credentials in commented-out code (and a Google OAuth client id in a
 * comment), both of which are in Git history and must be rotated.
 *
 * When `MAIL_DRY_RUN=true` or no credentials are present, mail is logged instead
 * of sent. That keeps local development working without embedding secrets, and
 * it fails visibly rather than throwing away the onboarding link.
 */

let transporter = null;

function hasCredentials() {
  return Boolean(config.MAIL_USER && (config.MAIL_PASS || config.MAIL_REFRESH_TOKEN));
}

function getTransporter() {
  if (transporter) return transporter;

  const useOAuth = Boolean(config.MAIL_REFRESH_TOKEN && config.MAIL_CLIENT_ID);

  transporter = nodemailer.createTransport({
    host: config.MAIL_HOST,
    port: config.MAIL_PORT,
    secure: config.MAIL_SECURE,
    auth: useOAuth
      ? {
          type: 'OAuth2',
          user: config.MAIL_USER,
          clientId: config.MAIL_CLIENT_ID,
          clientSecret: config.MAIL_CLIENT_SECRET,
          refreshToken: config.MAIL_REFRESH_TOKEN,
          accessToken: config.MAIL_ACCESS_TOKEN,
        }
      : { user: config.MAIL_USER, pass: config.MAIL_PASS },
  });
  return transporter;
}

/**
 * @returns {Promise<{sent: boolean, reason?: string, info?: string}>}
 */
async function sendMail({ to, subject, html }) {
  if (!to) throw new Error('sendMail requires a recipient');

  if (config.MAIL_DRY_RUN || !hasCredentials()) {
    const reason = config.MAIL_DRY_RUN ? 'MAIL_DRY_RUN is enabled' : 'no mail credentials configured';
    console.log(`[mailer] DRY RUN (${reason}) to=${to} subject="${subject}"`);
    return { sent: false, reason };
  }

  const info = await getTransporter().sendMail({
    from: config.MAIL_FROM || config.MAIL_USER,
    to,
    subject,
    html,
  });
  return { sent: true, info: info.messageId };
}

module.exports = { sendMail, hasCredentials };
