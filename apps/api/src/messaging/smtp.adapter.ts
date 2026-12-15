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
    await this.transport.sendMail({
      from: this.config.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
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
