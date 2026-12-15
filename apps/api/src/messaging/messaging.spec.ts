import { describe, expect, it } from 'vitest';
import { ChannelNotConnectedError, MessagingService } from './messaging.service.js';
import { otpEmail } from './templates.js';

describe('OTP email', () => {
  it('is written in the member language', () => {
    expect(otpEmail('a@b.co', '123456', 'en').subject).toBe('Your Aangan code: 123456');
    expect(otpEmail('a@b.co', '123456', 'hi').text).toContain('आपका Aangan कोड है: 123456');
    expect(otpEmail('a@b.co', '123456', 'gu').html).toContain('lang="gu"');
  });
  it('accepts only a 6-digit code', () => {
    expect(() => otpEmail('a@b.co', '<b>', 'en')).toThrow();
  });
});

describe('MessagingService', () => {
  it('SMS / WhatsApp are not connected yet (adapter shape only)', async () => {
    const service = new MessagingService(null, []);
    expect(service.canSend('SMS')).toBe(false);
    expect(service.canSend('WHATSAPP')).toBe(false);
    expect(service.canSend('EMAIL')).toBe(false);
    await expect(service.sendEmailOtp('a@b.co', '123456', 'en')).rejects.toBeInstanceOf(ChannelNotConnectedError);
  });
  it('sends through the email adapter', async () => {
    const sent: string[] = [];
    const service = new MessagingService({ name: 'test', send: async (m) => void sent.push(m.subject) }, []);
    await service.sendEmailOtp('a@b.co', '654321', 'en');
    expect(sent).toEqual(['Your Aangan code: 654321']);
  });
});
