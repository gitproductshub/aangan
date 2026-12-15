import type { Locale } from '../common/locale.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** One way of sending email (V5-20). Now: the owner's own SMTP server (V5-25). */
export interface EmailAdapter {
  readonly name: string;
  send(message: EmailMessage): Promise<void>;
}

/**
 * One way of sending a phone message (SMS / WhatsApp). Only the shape exists now: no provider is connected until
 * the owner says so (CLAUDE.md section 1, V5-20). A provider (e.g. MSG91) will be one class implementing this.
 */
export interface PhoneMessageAdapter {
  readonly name: string;
  readonly channel: 'SMS' | 'WHATSAPP';
  sendOtp(phone: string, code: string, locale: Locale): Promise<void>;
}

export const EMAIL_ADAPTER = Symbol('EMAIL_ADAPTER');
export const PHONE_ADAPTERS = Symbol('PHONE_ADAPTERS');
