import { BRAND_COLOR, brandColors, brandProblem, colorProblem, contrast, isBrandName, isSocialLink, renamed, withBrandName } from '@aangan/validation';
import { describe, expect, it } from 'vitest';
import { otpEmail, EMAIL_TEXTS, siteMessageEmail } from '../messaging/templates.js';
import { newsWords } from '../news/news-texts.js';
import { OWN_BRAND } from './brand.service.js';

const NAME = { en: 'Griha', hi: 'गृह', gu: 'ગૃહ' };

describe('branding (Phase 10.12)', () => {
  it('words stay readable on every colour he can choose, in Light and in Dark', () => {
    const steps = [0, 64, 128, 192, 255];
    const colors = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`)));
    let tried = 0;
    for (const color of colors.filter((c) => colorProblem(c) === null)) {
      tried++;
      const look = brandColors(color);
      expect(look.light.brand).toBe(color);
      for (const [mode, page] of [['light', '#ffffff'], ['dark', '#161b1f']] as const) {
        const c = look[mode] as Record<string, string>;
        const read = (ink: string, on: string, least: number) => expect(contrast(c[ink]!, c[on] ?? on), `${color} ${mode} ${ink} on ${on}`).toBeGreaterThanOrEqual(least);
        read('onBrand', 'brand', 4.2);
        for (const on of ['heroA', 'heroB']) read('heroInk', on, 4.49);
        for (const on of ['goA', 'goB']) read('goInk', on, 4.49);
        for (const ink of ['primary', 'link', 'linkHover', 'infoInk', 'faceInk']) read(ink, page, 4.5);
        for (const on of ['faceA', 'faceB']) read('faceInk', on, 4.5);
        if (mode === 'light') for (const ink of ['primary', 'infoInk']) read(ink, 'soft', 4.5);
      }
    }
    expect(tried).toBeGreaterThan(90);
    // Ours in, ours out.
    expect(brandColors(BRAND_COLOR).light).toMatchObject({ brand: '#00bcd4', heroA: '#26c6da', heroB: '#00b0c7', soft: '#e0f7fa', faceInk: '#006e7a' });
  });

  it('a colour nobody can see, a wrong name and a link to somewhere else are refused', () => {
    expect([colorProblem('#ffffff'), colorProblem('#ffff66'), colorProblem('red'), colorProblem('#1A237E'), colorProblem('#1a237e')]).toEqual(['LIGHT', 'LIGHT', 'NOT_COLOR', 'NOT_COLOR', null]);
    for (const good of ['Griha', 'Shree & Sons', "Mehta's 24", 'गृह', 'ગૃહ પ્રવેશ']) expect(isBrandName(good), good).toBe(true);
    for (const bad of ['A', ' Griha', 'x'.repeat(25), '<b>Hi</b>', '{n}', 'a\nb', '', null, '-Griha']) expect(isBrandName(bad), String(bad)).toBe(false);
    expect(isSocialLink('instagram', 'https://www.instagram.com/griha.junagadh')).toBe(true);
    for (const bad of ['https://instagram.com', 'https://instagram.com/', 'http://instagram.com/x', 'https://instagram.com.evil.example/x', 'https://evil.example/instagram.com/x', 'https://a:b@instagram.com/x', 'https://instagram.com:8443/x', 'javascript:alert(1)', 'https://facebook.com/x']) expect(isSocialLink('instagram', bad), bad).toBe(false);
    expect(brandProblem(OWN_BRAND)).toBeNull();
    expect(brandProblem({ ...OWN_BRAND, name: { ...NAME, gu: '' } })).toBe('name');
    expect(brandProblem({ ...OWN_BRAND, about: { en: 'About', hi: 'x'.repeat(171), gu: 'About' } })).toBe('about');
  });

  it('the name takes the place of ours in every spelling, and nowhere else', () => {
    expect(withBrandName('Aangan does not take part. aangan@example.com, Aanganwadi', NAME)).toBe('Griha does not take part. aangan@example.com, Aanganwadi');
    expect(withBrandName('आंगन को बताएं, आंगनवाड़ी', NAME)).toBe('गृह को बताएं, आंगनवाड़ी');
    expect(withBrandName('આંગણની ટીમ, આંગન', NAME)).toBe('ગૃહની ટીમ, ગૃહ');
    // Signs that mean something in a replacement are only signs.
    expect(withBrandName('Aangan!', { ...NAME, en: "A$&'s" })).toBe("A$&'s!");
    expect(withBrandName('Aangan', null)).toBe('Aangan');
    expect(renamed({ a: ['Aangan', 1], b: null }, NAME)).toEqual({ a: ['Griha', 1], b: null });
  });

  it('emails and notifications carry it; without one they are as before', () => {
    const plain = otpEmail('a@b.co', '123456', 'hi');
    expect(plain.html).toContain('>Aangan</p>');
    const look = { name: NAME, tagline: { en: 'Homes', hi: 'घर & ज़मीन', gu: 'ઘર' }, email: 'help@griha.example', color: '#5b2a86', icon: null };
    const mail = otpEmail('a@b.co', '123456', 'hi', 'LOGIN', { ...renamed(EMAIL_TEXTS, NAME), look });
    expect(mail.subject).toBe('Griha लॉगिन कोड: 123456');
    for (const part of ['>गृह</p>', 'घर &amp; ज़मीन<br>help@griha.example', '#5b2a86']) expect(mail.html).toContain(part);
    expect(mail.html + mail.text).not.toMatch(/Aangan|आंगन|#00838F/);
    // Only our own colour changes: delete stays red.
    expect(otpEmail('a@b.co', '123456', 'en', 'ACCOUNT_DELETE', { ...EMAIL_TEXTS, look }).html).toContain('#C62828');
    // What a visitor wrote is never touched.
    expect(siteMessageEmail('a@b.co', { name: 'X', phone: '1', text: 'I love Aangan' }, look).text).toContain('I love Aangan');
    expect(newsWords('ACCOUNT.ACTIVE', null, 'en', undefined, NAME)?.title).not.toContain('Aangan');
  });
});
