import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { SMTPServer } from 'smtp-server';
import { afterAll, describe, expect, it } from 'vitest';
import { DatabaseService } from '../database/database.service.js';
import { testConfig } from '../../test/test-config.js';
import { BrandService } from '../brand/brand.service.js';
import { ChangedTexts } from '../texts/changed-texts.service.js';
import { ChannelNotConnectedError, MessagingService } from './messaging.service.js';
import type { EmailAdapter, EmailProviderId } from './messaging.types.js';
import { SmtpEmailAdapter } from './smtp.adapter.js';
import { emailChangedEmail, newDeviceEmail, otpEmail } from './templates.js';

describe('OTP email', () => {
  it('is written in the member language', () => {
    expect(otpEmail('a@b.co', '123456', 'en').subject).toBe('Aangan login code: 123456');
    expect(otpEmail('a@b.co', '123456', 'hi').text).toContain('आपका Aangan लॉगिन कोड है: 123456');
    expect(otpEmail('a@b.co', '123456', 'gu').html).toContain('lang="gu"');
  });
  it('has its own colour, title and subject per job (login / registration / delete / new device)', () => {
    const login = otpEmail('a@b.co', '123456', 'en', 'LOGIN');
    const register = otpEmail('a@b.co', '123456', 'en', 'REGISTER');
    const remove = otpEmail('a@b.co', '123456', 'en', 'ACCOUNT_DELETE');
    expect(login.subject).toBe('Aangan login code: 123456');
    expect(register.subject).toBe('Aangan new account code: 123456');
    expect(remove.subject).toBe('ACCOUNT DELETE code: 123456');
    expect(login.html).toContain('#00838F');
    expect(register.html).toContain('#2E7D32');
    expect(remove.html).toContain('#C62828');
    expect(remove.html).toContain('do NOT use this code');
    expect(login.html).not.toContain('do NOT use');
    // The test mail reader and people find the code after "code is:".
    for (const m of [login, register, remove]) expect(m.text).toMatch(/code is: 123456/);
    // The code is alone in a box, on one line on every phone (owner 19 Dec), with no "double tap" hint.
    expect(login.html).toContain('user-select:all');
    expect(login.html).toContain('white-space:nowrap');
    for (const m of [login, register, remove]) expect(m.html).not.toMatch(/double tap|दो बार|બે વાર/i);
    expect(newDeviceEmail('a@b.co', 'PHONE', 'Chrome on Android', 'https://x.test/lock?t=1').html).toContain('#E65100');
  });
  it('email change: own codes for the old and the new email, and a lock alert in 3 languages (escaped)', () => {
    const old = otpEmail('a@b.co', '123456', 'en', 'EMAIL_CHANGE_OLD');
    const next = otpEmail('a@b.co', '123456', 'gu', 'EMAIL_CHANGE_NEW');
    expect(old.subject).toBe('Aangan email change code: 123456');
    expect(old.html).toContain('#6A1B9A');
    expect(old.html).toContain('do NOT use or share it');
    expect(old.text).toMatch(/code is: 123456/);
    expect(next.html).toContain('#1565C0');
    expect(next.subject).toBe('Aangan નવો ઇમેઇલ કોડ: 123456');
    const alert = emailChangedEmail('a@b.co', 'ra••••@x.co', 'https://x.test/lock?t=1&<b>');
    expect(alert.subject).toBe('Your Aangan email was changed');
    expect(alert.html).toContain('#AD1457');
    expect(alert.html).toContain('ra••••@x.co');
    expect(alert.html).toContain('lang="hi"');
    expect(alert.html).toContain('lang="gu"');
    expect(alert.html).not.toContain('<b>');
    expect(alert.text).toContain('Not you? Lock my account: https://x.test/lock?t=1');
  });
  it('accepts only a 6-digit code', () => {
    expect(() => otpEmail('a@b.co', '<b>', 'en')).toThrow();
  });
});

describe('MessagingService (email provider switch with 2FA + change log)', () => {
  const database = new DatabaseService(testConfig());
  const sent: string[] = [];
  const fake = (id: EmailProviderId): EmailAdapter => ({
    id,
    send: async (m) => void sent.push(`${id}:${m.subject}`),
    checkKeys: async () => 'ok',
  });
  const admin = () => ({ userId: randomUUID(), twoFactorVerifiedAt: new Date() });
  const both = () => new MessagingService(database, [fake('smtp'), fake('brevo')], [], new ChangedTexts(database), new BrandService(database, null));

  // A stored choice left by these tests is harmless: with only one provider's keys, that provider sends.
  afterAll(() => database.onModuleDestroy());

  it('SMS / WhatsApp are not connected yet; no email keys = "not connected"', async () => {
    const service = new MessagingService(database, [], [], new ChangedTexts(database), new BrandService(database, null));
    expect(service.canSend('SMS')).toBe(false);
    expect(service.canSend('WHATSAPP')).toBe(false);
    expect(service.canSend('EMAIL')).toBe(false);
    expect(service.emailProviders()).toEqual([]);
    await expect(service.sendEmailOtp('a@b.co', '123456', 'en')).rejects.toBeInstanceOf(ChannelNotConnectedError);
  });

  it('Super Admin switches the email provider; every change is logged', async () => {
    const service = both();
    expect(service.emailProviders()).toEqual(['smtp', 'brevo']);
    const by = admin();
    await service.changeEmailProvider({ ...by, reason: 'staging uses Brevo' }, 'brevo');
    await service.sendEmailOtp('a@b.co', '654321', 'en');
    expect(sent.at(-1)).toBe('brevo:Aangan login code: 654321');

    const log = await database.run({ kind: 'system', reason: 'test' }, (db) =>
      db.auditLog.findFirst({ where: { actorUserId: by.userId } }),
    );
    expect(log).toMatchObject({
      action: 'login.email_provider.change',
      actorRole: 'SUPER_ADMIN',
      details: { to: 'brevo', reason: 'staging uses Brevo' },
    });

    await service.changeEmailProvider(admin(), 'smtp');
    await service.sendEmailOtp('a@b.co', '111111', 'en');
    expect(sent.at(-1)).toBe('smtp:Aangan login code: 111111');
  });

  it('needs a fresh 2FA check and keys for the chosen provider', async () => {
    const onlyBrevo = new MessagingService(database, [fake('brevo')], [], new ChangedTexts(database), new BrandService(database, null));
    const old = { userId: randomUUID(), twoFactorVerifiedAt: new Date(Date.now() - 6 * 60_000) };
    await expect(onlyBrevo.changeEmailProvider(old, 'brevo')).rejects.toMatchObject({
      response: { code: 'TWO_FACTOR_REQUIRED' },
    });
    await expect(onlyBrevo.changeEmailProvider(admin(), 'smtp')).rejects.toMatchObject({
      response: { code: 'EMAIL_KEYS_MISSING' },
    });
  });

  it('if the chosen provider loses its keys, login email still goes out through the other one', async () => {
    await both().changeEmailProvider(admin(), 'smtp');
    const onlyBrevo = new MessagingService(database, [fake('brevo')], [], new ChangedTexts(database), new BrandService(database, null));
    expect(await onlyBrevo.emailProvider()).toBe('brevo');
    await onlyBrevo.sendEmailOtp('a@b.co', '222222', 'en');
    expect(sent.at(-1)).toBe('brevo:Aangan login code: 222222');
  });

  it('only Super Admin may change the setting (row-level security)', async () => {
    await expect(
      database.run({ kind: 'member', userId: randomUUID(), role: 'BROKER' }, (db) =>
        db.platformSetting.upsert({
          where: { key: 'login.email_provider' },
          create: { key: 'login.email_provider', value: 'smtp' },
          update: { value: 'smtp' },
        }),
      ),
    ).rejects.toThrow();
  });
});

describe('SMTP startup key check (logs in, sends nothing)', () => {
  it('right password = ok, wrong password = wrong-keys, no server = unreachable', async () => {
    const server = new SMTPServer({
      disabledCommands: ['STARTTLS'],
      allowInsecureAuth: true,
      onAuth: (auth, _s, cb) => (auth.password === 'right' ? cb(null, { user: 'otp' }) : cb(new Error('535 no'))),
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.server.address() as AddressInfo).port;
    const adapter = (password: string, p = port) =>
      new SmtpEmailAdapter('brevo', { host: '127.0.0.1', port: p, user: 'otp', password, from: 'a@example.com', tls: 'off' });
    try {
      expect(await adapter('right').checkKeys()).toBe('ok');
      expect(await adapter('wrong').checkKeys()).toBe('wrong-keys');
      expect(await adapter('right', 1).checkKeys()).toBe('unreachable');
    } finally {
      await new Promise<void>((resolve) => server.close(resolve));
    }
  });
});
