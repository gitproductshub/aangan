import { Inject, Injectable, Optional } from '@nestjs/common';
import type { Locale } from '../common/locale.js';
import { otpEmail } from './templates.js';
import { EMAIL_ADAPTER, type EmailAdapter, PHONE_ADAPTERS, type PhoneMessageAdapter } from './messaging.types.js';

export class ChannelNotConnectedError extends Error {
  constructor(readonly channel: string) {
    super(`${channel} is not connected`);
  }
}

/**
 * The one Messaging Service (V5-20). The rest of the app asks it to "send an OTP" and never knows which provider
 * does it: email goes through the SMTP adapter now; SMS / WhatsApp adapters can be added later without other changes.
 */
@Injectable()
export class MessagingService {
  constructor(
    @Optional() @Inject(EMAIL_ADAPTER) private readonly email: EmailAdapter | null,
    @Inject(PHONE_ADAPTERS) private readonly phone: PhoneMessageAdapter[],
  ) {}

  canSend(channel: 'EMAIL' | 'SMS' | 'WHATSAPP'): boolean {
    return channel === 'EMAIL' ? Boolean(this.email) : this.phone.some((a) => a.channel === channel);
  }

  async sendEmailOtp(to: string, code: string, locale: Locale): Promise<void> {
    if (!this.email) throw new ChannelNotConnectedError('EMAIL');
    await this.email.send(otpEmail(to, code, locale));
  }
}
