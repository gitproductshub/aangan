import { withRetry } from '../common/retry.js';
import nodemailer, { type Transporter } from 'nodemailer';
import type { KeyCheck } from '../common/key-check.js';
import type { SmtpConfig } from '../config.js';
import type { EmailAdapter, EmailMessage, EmailProviderId } from './messaging.types.js';

/**
 * Sends email over SMTP: the owner's own domain server ("smtp") or Brevo's relay ("brevo").
 * TLS certificates are always checked.
 */
export class SmtpEmailAdapter implements EmailAdapter {
  private readonly transport: Transporter;

  constructor(
    readonly id: EmailProviderId,
    private readonly config: SmtpConfig,
  ) {
    this.transport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.tls === 'implicit',
      requireTLS: config.tls === 'starttls',
      ignoreTLS: config.tls === 'off',
      auth: { user: config.user, pass: config.password },
      tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }

  async send(message: EmailMessage): Promise<void> {
    // One more try when the server could not be reached or said "try later" (4xx); a refusal (5xx) is final.
    await withRetry(
      () =>
        this.transport.sendMail({
          from: message.fromName ? { name: message.fromName, address: /[^\s<>]+@[^\s<>]+/.exec(this.config.from)?.[0] ?? '' } : this.config.from,
          to: message.to,
          subject: message.subject,
          text: message.text,
          html: message.html,
        }),
      { waitMs: 500, retryable: isTemporarySmtpError },
    );
  }

  /** Logs in to the server without sending anything. Only a refused login counts as "wrong keys". */
  async checkKeys(): Promise<KeyCheck> {
    try {
      await this.transport.verify();
      return 'ok';
    } catch (error) {
      const e = error as { code?: string; responseCode?: number };
      return e.code === 'EAUTH' || e.responseCode === 535 ? 'wrong-keys' : 'unreachable';
    }
  }
}

/** Network trouble or a "try later" answer (421, 450-452): worth one more try. */
export function isTemporarySmtpError(error: unknown): boolean {
  const e = error as { code?: string; responseCode?: number };
  if (e.code && ['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS'].includes(e.code)) return true;
  return typeof e.responseCode === 'number' && e.responseCode >= 400 && e.responseCode < 500;
}
