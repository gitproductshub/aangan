import type { KeyCheck } from '../common/key-check.js';
import type { Locale } from '../common/locale.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Instead of the name that stands before the address in the settings (Phase 10.12). */
  fromName?: string;
}

/**
 * Email providers (V5-20, V5-25, owner rule 15 Dec). The order is the default when Super Admin has not chosen:
 * the own domain server first (live), then Brevo (staging). A new provider later = one new adapter + one id here.
 */
export const EMAIL_PROVIDERS = ['smtp', 'brevo'] as const;
export type EmailProviderId = (typeof EMAIL_PROVIDERS)[number];

/** One way of sending email. */
export interface EmailAdapter {
  readonly id: EmailProviderId;
  send(message: EmailMessage): Promise<void>;
  /** Startup check: does the provider accept the login / key? (sends nothing) */
  checkKeys(): Promise<KeyCheck>;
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

export const EMAIL_ADAPTERS = Symbol('EMAIL_ADAPTERS');
export const PHONE_ADAPTERS = Symbol('PHONE_ADAPTERS');
