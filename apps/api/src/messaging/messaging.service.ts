import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Locale } from '../common/locale.js';
import { DatabaseService } from '../database/database.service.js';
import { ProviderSetting, type SuperAdminChange } from '../settings/provider-setting.js';
import { dataReadyEmail, emailChangedEmail, memberAddedEmail, newDeviceEmail, siteMessageEmail, type OtpEmailKind, otpEmail, type SiteMessage, teamInviteEmail, testEmail, type TeamInvite, ticketAnswerEmail, type TicketAnswer } from './templates.js';
import {
  EMAIL_ADAPTERS,
  EMAIL_PROVIDERS,
  type EmailAdapter,
  type EmailMessage,
  type EmailProviderId,
  PHONE_ADAPTERS,
  type PhoneMessageAdapter,
} from './messaging.types.js';

export class ChannelNotConnectedError extends Error {
  constructor(readonly channel: string) {
    super(`${channel} is not connected`);
  }
}

/**
 * The one Messaging Service (V5-20). The rest of the app asks it to "send an OTP" and never knows which provider
 * does it. Email: Super Admin picks the provider (Settings > Login aur OTP > Email provider; owner rule 15 Dec).
 * SMS / WhatsApp adapters can be added later without other changes.
 */
@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);
  private readonly emailSetting: ProviderSetting<EmailProviderId>;

  constructor(
    database: DatabaseService,
    @Inject(EMAIL_ADAPTERS) private readonly email: EmailAdapter[],
    @Inject(PHONE_ADAPTERS) private readonly phone: PhoneMessageAdapter[],
  ) {
    this.emailSetting = new ProviderSetting(database, 'login.email_provider', EMAIL_PROVIDERS, {
      action: 'login.email_provider.change',
      keysMissing: 'EMAIL_KEYS_MISSING',
    });
  }

  canSend(channel: 'EMAIL' | 'SMS' | 'WHATSAPP'): boolean {
    return channel === 'EMAIL' ? this.email.length > 0 : this.phone.some((a) => a.channel === channel);
  }

  /** Email providers Super Admin can pick now: only those whose keys are in the env. No "Off": login needs email. */
  emailProviders(): EmailProviderId[] {
    return EMAIL_PROVIDERS.filter((p) => this.email.some((a) => a.id === p));
  }

  /** The provider that sends now: Super Admin's choice, or the first one with keys (null = none set up). */
  async emailProvider(): Promise<EmailProviderId | null> {
    const chosen = await this.emailSetting.read();
    const available = this.emailProviders();
    if (chosen && available.includes(chosen)) return chosen;
    // Keys of the chosen provider were removed: keep logins working with another provider, and say so in the logs.
    if (chosen) this.logger.warn(`Email provider "${chosen}" has no keys; using ${available[0] ?? 'none'}`);
    return available[0] ?? null;
  }

  async sendEmailOtp(to: string, code: string, locale: Locale, kind: OtpEmailKind = 'LOGIN'): Promise<void> {
    const id = await this.emailProvider();
    const adapter = this.email.find((a) => a.id === id);
    if (!adapter) throw new ChannelNotConnectedError('EMAIL');
    await adapter.send(otpEmail(to, code, locale, kind));
  }

  /** "Your account opened on a new device" notice with the lock link (device lock, V5-23). */
  async sendNewDeviceNotice(to: string, kind: 'PHONE' | 'COMPUTER', label: string, lockUrl: string): Promise<void> {
    const id = await this.emailProvider();
    const adapter = this.email.find((a) => a.id === id);
    if (!adapter) throw new ChannelNotConnectedError('EMAIL');
    await adapter.send(newDeviceEmail(to, kind, label, lockUrl));
  }

  /** "Your email was changed. Not you? Lock" alert to the old email (email change, owner 18 Dec). */
  async sendEmailChangedNotice(to: string, newEmailMasked: string, lockUrl: string): Promise<void> {
    const id = await this.emailProvider();
    const adapter = this.email.find((a) => a.id === id);
    if (!adapter) throw new ChannelNotConnectedError('EMAIL');
    await adapter.send(emailChangedEmail(to, newEmailMasked, lockUrl));
  }

  /** "Contact us" of the website: the message goes to Super Admin (Phase 4.1). */
  async sendSiteMessage(to: string, message: SiteMessage): Promise<void> {
    const id = await this.emailProvider();
    const adapter = this.email.find((a) => a.id === id);
    if (!adapter) throw new ChannelNotConnectedError('EMAIL');
    await adapter.send(siteMessageEmail(to, message));
  }

  /** "X has added you to its team on Aangan" (Phase 6.4). */
  async sendTeamInvite(to: string, invite: TeamInvite): Promise<void> {
    const id = await this.emailProvider();
    const adapter = this.email.find((a) => a.id === id);
    if (!adapter) throw new ChannelNotConnectedError('EMAIL');
    await adapter.send(teamInviteEmail(to, invite));
  }

  /** The answer of support to a ticket (Phase 9.3). */
  async sendTicketAnswer(to: string, answer: TicketAnswer): Promise<void> {
    const id = await this.emailProvider();
    const adapter = this.email.find((a) => a.id === id);
    if (!adapter) throw new ChannelNotConnectedError('EMAIL');
    await adapter.send(ticketAnswerEmail(to, answer));
  }

  /** Super Admin made this account (Phase 10.7). */
  async sendMemberAdded(to: string, url: string): Promise<void> {
    await this.sendNow(memberAddedEmail(to, url));
  }

  /** The copy of his data waits in the app (Phase 10.7). */
  async sendDataReady(to: string, url: string): Promise<void> {
    await this.sendNow(dataReadyEmail(to, url));
  }

  private async sendNow(message: EmailMessage): Promise<void> {
    const id = await this.emailProvider();
    const adapter = this.email.find((a) => a.id === id);
    if (!adapter) throw new ChannelNotConnectedError('EMAIL');
    await adapter.send(message);
  }

  /** To Super Admin himself, through the company he looks at (Phase 10.3). */
  async sendTest(to: string, provider: EmailProviderId): Promise<void> {
    const adapter = this.email.find((a) => a.id === provider);
    if (!adapter) throw new ChannelNotConnectedError('EMAIL');
    await adapter.send(testEmail(to));
  }

  /** Every configured email adapter, for the startup key check. */
  emailAdapters(): readonly EmailAdapter[] {
    return this.email;
  }

  /** Super Admin switch with 2FA confirm and change log (audit_logs, append-only). */
  async changeEmailProvider(by: SuperAdminChange, next: EmailProviderId): Promise<void> {
    await this.emailSetting.change(by, next, this.emailProviders(), await this.emailProvider());
  }
}
