import { describe, expect, it } from 'vitest';
import {
  isBannerLink,
  isBannerText,
  cleanBackupInput,
  cleanEmail,
  cleanOtpInput,
  cleanPhoneInput,
  emailDomain,
  isEmail,
  isDay,
  isIndianMobile,
  isNote,
  isCity,
  isFullName,
  isBackupCode,
  isOtp,
  isRegisterRole,
  LIMITS,
  normalizeEmail,
  cleanText,
  cleanNumberInput,
  hasContact,
  listingAnswerOk,
  listingMissing,
  listingAsks,
  listingNotAsked,
  listingSteps,
  purposeFits,
  isPerDay,
  isVisitTime,
  VISIT_HOURS,
  visitAt,
} from '@aangan/validation';

// The one validation schema (packages/validation) used by the web and the API (validation rule, V5-28).
describe('shared validation schema', () => {
  it('accepts any real email, not only Gmail, and trims spaces', () => {
    for (const ok of ['ramesh@gmail.com', ' meena.shah@yahoo.co.in ', 'a+b@company.com', 'x@sub.domain.org'])
      expect(isEmail(ok)).toBe(true);
    for (const bad of ['', 'ramesh', 'ramesh@gmail', 'a@b.c', 'a b@gmail.com', 'a@@gmail.com', '@gmail.com', 'a@gmail..com'])
      expect(isEmail(bad)).toBe(false);
    expect(isEmail(`${'a'.repeat(65)}@gmail.com`)).toBe(false);
    expect(isEmail(`a@${'b'.repeat(250)}.com`)).toBe(false);
    expect(cleanEmail('  Ramesh@Gmail.COM ')).toBe('ramesh@gmail.com');
    expect(emailDomain('a@Mail.Example.in')).toBe('mail.example.in');
  });

  it('Gmail dots and +tags count as one account (V5-21)', () => {
    expect(normalizeEmail('R.a.mesh+demo@gmail.com')).toBe('ramesh@gmail.com');
    expect(normalizeEmail('ramesh+x@googlemail.com')).toBe('ramesh@gmail.com');
    expect(normalizeEmail('r.amesh+x@company.com')).toBe('r.amesh+x@company.com');
  });

  it('phone: +91, exactly 10 digits, first digit 6-9, digits only', () => {
    expect(cleanPhoneInput('98765abc43210')).toBe('9876543210');
    expect(cleanPhoneInput('+91 98765 43210')).toBe('9876543210');
    expect(cleanPhoneInput('098765 43210')).toBe('9876543210');
    expect(cleanPhoneInput('987654321099')).toHaveLength(LIMITS.phone);
    expect(isIndianMobile('9876543210')).toBe(true);
    expect(isIndianMobile('6000000000')).toBe(true);
    for (const bad of ['5876543210', '987654321', '98765432100', '0987654321', '98765 4321'])
      expect(isIndianMobile(bad)).toBe(false);
  });

  it('OTP: only 6 digits', () => {
    expect(cleanOtpInput('Code: 123 456 789')).toBe('123456');
    expect(isOtp('123456')).toBe(true);
    expect(isOtp('12345')).toBe(false);
    expect(isOtp('12345a')).toBe(false);
    expect(cleanBackupInput(' 12345-67890 99')).toBe('1234567890');
    expect([isBackupCode('1234567890'), isBackupCode('123456'), isBackupCode('12345 67890')]).toEqual([true, false, false]);
  });

  it('full name and city: letters of any language, trimmed, 2 to max length', () => {
    for (const ok of ['Ramesh Patel', 'R. K. Shah', "D'Souza", 'रमेश पटेल', 'રમેશ પટેલ', 'Junagadh', 'Navi Mumbai'])
      expect(isFullName(ok) && isCity(ok)).toBe(true);
    for (const bad of ['', ' ', 'A', 'Ramesh1', 'ramesh@x', '.Ramesh', 'a'.repeat(LIMITS.fullName + 1)]) expect(isFullName(bad)).toBe(false);
    expect(isCity('a'.repeat(LIMITS.city + 1))).toBe(false);
    expect(cleanText('  Ramesh   Patel ')).toBe('Ramesh Patel');
  });

  it('only the 5 member roles can register (Common p3)', () => {
    for (const ok of ['customer', 'broker', 'builder', 'developer', 'vendor']) expect(isRegisterRole(ok)).toBe(true);
    for (const bad of ['super_admin', 'staff', 'SUPER_ADMIN', '', undefined]) expect(isRegisterRole(bad)).toBe(false);
  });

  it('a note and a day of the calendar (Phase 2.8)', () => {
    for (const ok of ['x', 'कल मीटिंग', 'a'.repeat(LIMITS.note)]) expect(isNote(ok)).toBe(true);
    for (const bad of ['', '  ', 'a'.repeat(LIMITS.note + 1), undefined]) expect(isNote(bad)).toBe(false);
    for (const ok of ['2026-01-01', '2028-02-29', '2126-12-31']) expect(isDay(ok)).toBe(true);
    for (const bad of ['2025-12-31', '2127-01-01', '2026-02-29', '2026-13-01', '24/12/2026', '', undefined]) expect(isDay(bad)).toBe(false);
  });
});

describe('property (Phase 3.2)', () => {
  it('finds a phone number, email or link in a text everybody reads', () => {
    for (const bad of ['98250 12345', '+91-98250-12345', '0 98250.12345', '(98250) 12345', '९८२५०१२३४५', 'me@mail.com', 'see www.x', 'aangan.in', 'https://x', 'wa.me/1', 'insta @my_home']) expect(hasContact(bad), bad).toBe(true);
    for (const good of [null, '', '3 BHK, 1250 sq ft, 45,00,000', 'Built in 2015. In good order.', 'Survey no 9825/12', '24 x 7 water, 1.5 km from school']) expect(hasContact(good), String(good)).toBe(false);
  });
  it('number boxes keep digits only, also Hindi and Gujarati ones', () => {
    expect(cleanNumberInput('45,00,000 ₹')).toBe('4500000');
    expect(cleanNumberInput('૪૫')).toBe('45');
    expect(cleanNumberInput('007')).toBe('7');
    expect(cleanNumberInput('2.5.55', true)).toBe('2.55');
    expect(cleanNumberInput('.5', true)).toBe('0.5');
  });
  it('steps and what is missing depend on the kind of property', () => {
    expect(listingSteps({ form: 'LAND', purpose: 'SELL' })).not.toContain('details');
    expect(listingMissing({ form: 'HOME', purpose: 'SELL', typeId: 'x', cityId: 'x', areaText: 'x', size: 1, unit: 'SQFT', price: 1 })).toEqual(['bhk', 'floors', 'possession']);
    expect(listingMissing({ form: 'FLAT', purpose: 'SELL' }, 'details')).toEqual(['bhk', 'floor', 'floors', 'possession']);
    expect([listingMissing({ form: 'SHOP', purpose: 'SELL' }, 'details'), listingMissing({ form: 'FARM', purpose: 'SELL' }, 'details'), listingMissing({ form: 'FACTORY', purpose: 'SELL' }, 'details')]).toEqual([['floor'], ['water', 'road'], ['zone']]);
    expect(listingMissing({ form: 'SHOP', purpose: 'SELL' }, 'place')).toEqual(['cityId', 'areaId']);
    expect(listingAnswerOk('price', null)).toBe(true);
    // On rent (Phase 3.5): deposit and to whom; not who owns it.
    expect(listingMissing({ form: 'HOME', purpose: 'RENT', size: 1, unit: 'SQFT', price: 1, bhk: 1, tenants: [] }, 'price')).toEqual(['deposit']);
    expect(listingMissing({ form: 'HOME', purpose: 'RENT', bhk: 1, floors: 1, tenants: [] }, 'details')).toEqual(['tenants', 'furnishing']);
    expect(listingAsks({ form: 'HOME', purpose: 'RENT' }, 'details').more).not.toContain('ownership');
    expect(listingNotAsked({ form: 'FARM', purpose: 'SELL' })).toEqual(expect.arrayContaining(['bhk', 'deposit', 'tenants', 'facing', 'power']));
    expect(listingNotAsked({ form: 'FARM', purpose: 'SELL' })).not.toContain('survey');
    expect(listingSteps({ form: 'FARM', purpose: 'SELL' })).toEqual(['type', 'place', 'price', 'details', 'media', 'words']);
    expect([purposeFits('RENT', 'FARM'), purposeFits('RENT', 'LAND'), purposeFits('RENT', 'FACTORY'), purposeFits('SELL', 'FARM')]).toEqual([false, false, true, true]);
    expect(listingAnswerOk('typeId', null)).toBe(false);
  });
  it('a visit is a full hour of the day in Indian time, soon, never in the past; numbers of one day are 1 to 99', () => {
    const now = Date.parse('2026-12-25T06:00:00Z'); // 11:30 in India
    expect(new Date(visitAt('2026-12-26', 11)).toISOString()).toBe('2026-12-26T05:30:00.000Z');
    expect(VISIT_HOURS.filter((h) => isVisitTime(visitAt('2026-12-25', h), now))[0]).toBeGreaterThanOrEqual(12);
    expect(isVisitTime(visitAt('2026-12-26', 11), now)).toBe(true);
    expect(isVisitTime('2026-12-26T05:45:00.000Z', now)).toBe(false);
    expect(isVisitTime(visitAt('2026-12-24', 11), now)).toBe(false);
    expect(isVisitTime(visitAt('2027-03-01', 11), now)).toBe(false);
    expect([0, 1, 99, 100, 2.5].map((n) => isPerDay(n))).toEqual([false, true, true, false, false]);
  });
  it('the link of an ad is a page of our website or a secure address, never a script; its words are short', () => {
    const good = ['/', '/projects', '/properties?for=RENT', '/about#contact', 'https://example.com', 'https://example.com/a?b=1#c'];
    const bad = ['', 'projects', '//example.com', '/\\example.com', 'http://example.com', 'javascript:alert(1)', 'https:example.com', 'https://user:pw@example.com', 'https://localhost', 'https://example.com/a b', `/a${String.fromCharCode(0)}b`, `/${'a'.repeat(300)}`, null];
    expect([good.filter(isBannerLink), bad.filter(isBannerLink)]).toEqual([good, []]);
    expect([isBannerText('ab', 60), isBannerText(' a ', 60), isBannerText('a'.repeat(61), 60), isBannerText('', 60)]).toEqual([true, false, false, false]);
  });
});
