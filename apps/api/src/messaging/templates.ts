import { renamed, TEAM } from '@aangan/validation';
import type { Locale } from '../common/locale.js';
import type { Look } from '../brand/brand.service.js';
import type { EmailMessage } from './messaging.types.js';

// One email template per job (owner rule 17 Dec): login, registration, delete account and new device each have their
// own colour, title, subject and words, so nobody types a delete code by mistake. A new kind of email later gets its
// own entry here (never the common one). The code is the only changing part, so no HTML escaping issue.
export type OtpEmailKind = 'LOGIN' | 'REGISTER' | 'ACCOUNT_DELETE' | 'EMAIL_CHANGE_OLD' | 'EMAIL_CHANGE_NEW';

interface OtpWords {
  /** Subject; {code} is replaced. */
  subject: string;
  /** Title in the coloured band. */
  title: string;
  /** "Your Aangan ... code is" (the English text keeps "code is" so the test mail reader can find the code). */
  intro: string;
  /** Extra warning line (delete account only), or ''. */
  warn: string;
}
const COMMON: Record<Locale, { valid: string; never: string; ignore: string }> = {
  en: {
    valid: 'It is valid for 5 minutes.',
    never: 'Do not share this code with anyone. Aangan will never ask you for it.',
    ignore: 'If you did not ask for this code, you can ignore this email.',
  },
  hi: {
    valid: 'यह 5 मिनट तक मान्य है।',
    never: 'यह कोड किसी को न बताएं। Aangan आपसे यह कोड कभी नहीं मांगेगा।',
    ignore: 'अगर आपने यह कोड नहीं मांगा, तो इस ईमेल को अनदेखा करें।',
  },
  gu: {
    valid: 'તે 5 મિનિટ સુધી માન્ય છે.',
    never: 'આ કોડ કોઈને ન કહો. Aangan તમારી પાસે આ કોડ ક્યારેય નહીં માંગે.',
    ignore: 'જો તમે આ કોડ માંગ્યો ન હોય, તો આ ઇમેઇલને અવગણો.',
  },
};
const OTP_WORDS: Record<OtpEmailKind, Record<Locale, OtpWords>> = {
  LOGIN: {
    en: { subject: 'Aangan login code: {code}', title: 'Log in', intro: 'Your Aangan login code is', warn: '' },
    hi: { subject: 'Aangan लॉगिन कोड: {code}', title: 'लॉगिन', intro: 'आपका Aangan लॉगिन कोड है', warn: '' },
    gu: { subject: 'Aangan લૉગિન કોડ: {code}', title: 'લૉગિન', intro: 'તમારો Aangan લૉગિન કોડ છે', warn: '' },
  },
  REGISTER: {
    en: { subject: 'Aangan new account code: {code}', title: 'Create your account', intro: 'Your Aangan new account code is', warn: '' },
    hi: { subject: 'Aangan नया खाता कोड: {code}', title: 'नया खाता बनाएं', intro: 'आपका Aangan नया खाता कोड है', warn: '' },
    gu: { subject: 'Aangan નવું ખાતું કોડ: {code}', title: 'નવું ખાતું બનાવો', intro: 'તમારો Aangan નવું ખાતું કોડ છે', warn: '' },
  },
  ACCOUNT_DELETE: {
    en: {
      subject: 'ACCOUNT DELETE code: {code}',
      title: 'Delete your account',
      intro: 'Your Aangan account delete code is',
      warn: 'This code closes your account. If you did not ask to delete it, do NOT use this code.',
    },
    hi: {
      subject: 'खाता हटाने का कोड: {code}',
      title: 'खाता हटाएं',
      intro: 'आपका Aangan खाता हटाने का कोड है',
      warn: 'यह कोड आपका खाता बंद करता है। अगर आपने खाता हटाने को नहीं कहा, तो यह कोड इस्तेमाल न करें।',
    },
    gu: {
      subject: 'ખાતું કાઢવાનો કોડ: {code}',
      title: 'ખાતું કાઢી નાખો',
      intro: 'તમારો Aangan ખાતું કાઢવાનો કોડ છે',
      warn: 'આ કોડ તમારું ખાતું બંધ કરે છે. જો તમે ખાતું કાઢવા કહ્યું ન હોય, તો આ કોડ વાપરશો નહીં.',
    },
  },
  // Email change, step 1: to the CURRENT email. The warning says what the code does, so nobody gives it away.
  EMAIL_CHANGE_OLD: {
    en: {
      subject: 'Aangan email change code: {code}',
      title: 'Change your email',
      intro: 'Your Aangan email change code is',
      warn: 'This code lets someone move your account to a new email. If you did not ask for it, do NOT use or share it.',
    },
    hi: {
      subject: 'Aangan ईमेल बदलने का कोड: {code}',
      title: 'ईमेल बदलें',
      intro: 'आपका Aangan ईमेल बदलने का कोड है',
      warn: 'इस कोड से आपका खाता नए ईमेल पर जा सकता है। अगर आपने नहीं मांगा, तो यह कोड इस्तेमाल न करें, किसी को न बताएं।',
    },
    gu: {
      subject: 'Aangan ઇમેઇલ બદલવાનો કોડ: {code}',
      title: 'ઇમેઇલ બદલો',
      intro: 'તમારો Aangan ઇમેઇલ બદલવાનો કોડ છે',
      warn: 'આ કોડથી તમારું ખાતું નવા ઇમેઇલ પર જઈ શકે છે. જો તમે માંગ્યો ન હોય, તો આ કોડ વાપરશો નહીં, કોઈને કહેશો નહીં.',
    },
  },
  // Email change, step 2: to the NEW email.
  EMAIL_CHANGE_NEW: {
    en: { subject: 'Aangan new email code: {code}', title: 'Confirm your new email', intro: 'Your Aangan new email code is', warn: '' },
    hi: { subject: 'Aangan नया ईमेल कोड: {code}', title: 'नया ईमेल पक्का करें', intro: 'आपका Aangan नया ईमेल कोड है', warn: '' },
    gu: { subject: 'Aangan નવો ઇમેઇલ કોડ: {code}', title: 'નવો ઇમેઇલ પાકો કરો', intro: 'તમારો Aangan નવો ઇમેઇલ કોડ છે', warn: '' },
  },
};
/**
 * Band colour per job: login = brand teal, registration = green, delete = red, new device = orange, email change code
 * to the old email = purple, to the new email = blue, "your email was changed" alert = magenta.
 */
const KIND_COLOR: Record<OtpEmailKind | 'DEVICE' | 'EMAIL_CHANGED' | 'SITE', string> = {
  LOGIN: '#00838F',
  REGISTER: '#2E7D32',
  ACCOUNT_DELETE: '#C62828',
  EMAIL_CHANGE_OLD: '#6A1B9A',
  EMAIL_CHANGE_NEW: '#1565C0',
  DEVICE: '#E65100',
  EMAIL_CHANGED: '#AD1457',
  SITE: '#00838F',
};
/** Light background of the warning box, per band colour. */
const WARN_BG: Partial<Record<OtpEmailKind, string>> = { ACCOUNT_DELETE: '#FDECEA', EMAIL_CHANGE_OLD: '#F3E5F5' };

/** The shared frame: coloured band with the title, white card below. */
function frame(locale: string, color: string, title: string, inner: string, look: Look | undefined): string {
  // With a branding of its own (Phase 10.12): its name in the band, and at the end its line and where help is.
  const end = [look?.tagline?.[locale as Locale], look?.email].filter((line) => !!line).map((line) => escapeHtml(line as string));
  return `<!doctype html><html lang="${locale}"><body style="margin:0;background:#F3F6F8;font-family:'Plus Jakarta Sans',Arial,sans-serif;color:#111A1E">
<div style="max-width:480px;margin:0 auto;padding:24px 16px">
<div style="background:#FFFFFF;border:1.5px solid ${color};border-radius:22px;overflow:hidden">
<div style="background:${color};color:#FFFFFF;padding:16px 24px"><p style="margin:0;font-size:13px;font-weight:700;letter-spacing:.4px">${escapeHtml(look?.name?.[locale as Locale] ?? 'Aangan')}</p><p style="margin:2px 0 0;font-size:20px;font-weight:800">${escapeHtml(title)}</p></div>
<div style="padding:24px">${inner}</div></div>${end.length ? `<p style="margin:14px 0 0;text-align:center;font-size:12.5px;line-height:1.6;color:#5F6F76">${end.join('<br>')}</p>` : ''}</div></body></html>`;
}

/** The two bands in our own colour take the colour of the branding; the others say what the email is about. */
const colorOf = (kind: keyof typeof KIND_COLOR, look: Look | undefined): string => ((kind === 'LOGIN' || kind === 'SITE') && look?.color) || KIND_COLOR[kind];

export function otpEmail(to: string, code: string, locale: Locale, kind: OtpEmailKind = 'LOGIN', texts: EmailTexts = EMAIL_TEXTS): EmailMessage {
  if (!/^\d{6}$/.test(code)) throw new Error('OTP code must be 6 digits');
  const w = texts[kind][locale];
  const c = texts.COMMON[locale];
  const color = colorOf(kind, texts.look);
  const text = `${w.warn ? `${w.warn}\n\n` : ''}${w.intro}: ${code}\n\n${c.valid}\n${c.never}\n\n${c.ignore}\n`;
  const warn = w.warn
    ? `<p style="margin:0 0 16px;padding:12px 14px;border-radius:12px;background:${WARN_BG[kind] ?? '#FDECEA'};border:1px solid ${color};color:${color};font-size:14px;font-weight:700;line-height:1.5">${escapeHtml(w.warn)}</p>`
    : '';
  // The code sits alone in its own box, on ONE line on every phone (owner 19 Dec): 30px digits with a small gap fit a 320px
  // screen, and nowrap never breaks them. One unbroken number, so a long press selects all of it (email apps allow no copy
  // button, and Gmail's double tap zooms, so no "double tap" hint).
  const inner = `${warn}<p style="margin:0 0 8px;font-size:15px;color:#5F6F76">${escapeHtml(w.intro)}</p>
<p style="margin:0;padding:14px 12px;text-align:center;border-radius:16px;border:2px dashed ${color};background:#F8FAFB;font-size:30px;line-height:1.2;font-weight:800;letter-spacing:6px;white-space:nowrap;color:${color};-webkit-user-select:all;user-select:all">${code}</p>
<p style="margin:16px 0 0;font-size:14px;line-height:1.6">${escapeHtml(c.valid)}<br>${escapeHtml(c.never)}</p>
<p style="margin:16px 0 0;font-size:12.5px;color:#5F6F76">${escapeHtml(c.ignore)}</p>`;
  return { to, subject: w.subject.replace('{code}', code), text, html: frame(locale, color, w.title, inner, texts.look) };
}

// "Your account opened on a new device" notice (device lock, V5-23). One email with all 3 languages (the member's
// language is not stored); the "Aap nahi the?" button locks the account.
const DEVICE_TEXT: Record<Locale, { subject: string; body: string; button: string }> = {
  en: {
    subject: 'Your Aangan account was opened on a new device',
    body: 'Your account was opened on a new {kind} ({label}). The device that was logged in before is now logged out.',
    button: 'Not you? Lock my account',
  },
  hi: {
    subject: 'आपका Aangan खाता नए डिवाइस पर खुला',
    body: 'आपका खाता नए {kind} ({label}) पर खुला। पहले वाला डिवाइस अब लॉग आउट हो गया है।',
    button: 'आप नहीं थे? खाता लॉक करें',
  },
  gu: {
    subject: 'તમારું Aangan ખાતું નવા ડિવાઇસ પર ખુલ્યું',
    body: 'તમારું ખાતું નવા {kind} ({label}) પર ખુલ્યું. પહેલાં લૉગ ઇન હતું તે ડિવાઇસ હવે લૉગ આઉટ છે.',
    button: 'તમે નહોતા? ખાતું લૉક કરો',
  },
};
const KIND_WORD: Record<Locale, { PHONE: string; COMPUTER: string }> = {
  en: { PHONE: 'phone', COMPUTER: 'computer' },
  hi: { PHONE: 'फोन', COMPUTER: 'कंप्यूटर' },
  gu: { PHONE: 'ફોન', COMPUTER: 'કમ્પ્યુટર' },
};
const LOCALE_ORDER: Locale[] = ['en', 'hi', 'gu'];

/** `label` is our own short text ("Chrome on Android"); `lockUrl` is built by us. Neither holds user-typed text. */
export function newDeviceEmail(to: string, deviceKind: 'PHONE' | 'COMPUTER', label: string, lockUrl: string, texts: EmailTexts = EMAIL_TEXTS): EmailMessage {
  const parts = LOCALE_ORDER.map((l) => {
    const t = texts.DEVICE[l];
    return { l, body: t.body.replace('{kind}', KIND_WORD[l][deviceKind]).replace('{label}', label), button: t.button };
  });
  const text = parts.map((p) => `${p.body}\n${p.button}: ${lockUrl}`).join('\n\n') + '\n';
  const blocks = parts
    .map(
      (p) => `<p style="margin:16px 0 8px;font-size:14px;line-height:1.6" lang="${p.l}">${escapeHtml(p.body)}</p>
<p style="margin:0 0 8px"><a href="${escapeHtml(lockUrl)}" style="display:inline-block;background:#E65100;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 18px;border-radius:14px" lang="${p.l}">${escapeHtml(p.button)}</a></p>`,
    )
    .join('');
  const html = frame('en', KIND_COLOR.DEVICE, texts.DEVICE.en.subject, blocks, texts.look);
  return { to, subject: texts.DEVICE.en.subject, text, html };
}

// "Your email was changed" alert to the OLD email (email change, owner 18 Dec). All 3 languages in one email (the member's
// language is not stored); the lock button is the same "Aap nahi the?" lock as the new-device email.
const CHANGED_TEXT: Record<Locale, { subject: string; body: string; button: string }> = {
  en: {
    subject: 'Your Aangan email was changed',
    body: 'The email of your Aangan account was changed to {email}. This address will not get Aangan emails any more.',
    button: 'Not you? Lock my account',
  },
  hi: {
    subject: 'आपका Aangan ईमेल बदल दिया गया',
    body: 'आपके Aangan खाते का ईमेल बदलकर {email} कर दिया गया। इस पते पर अब Aangan के ईमेल नहीं आएंगे।',
    button: 'आप नहीं थे? खाता लॉक करें',
  },
  gu: {
    subject: 'તમારો Aangan ઇમેઇલ બદલાયો',
    body: 'તમારા Aangan ખાતાનો ઇમેઇલ બદલીને {email} કરવામાં આવ્યો. આ સરનામે હવે Aangan ના ઇમેઇલ નહીં આવે.',
    button: 'તમે નહોતા? ખાતું લૉક કરો',
  },
};

/** `newEmailMasked` is made by us from a checked email ("ra••••@gmail.com"); `lockUrl` is built by us. Both are escaped. */
export function emailChangedEmail(to: string, newEmailMasked: string, lockUrl: string, texts: EmailTexts = EMAIL_TEXTS): EmailMessage {
  const color = KIND_COLOR.EMAIL_CHANGED;
  const parts = LOCALE_ORDER.map((l) => {
    const t = texts.CHANGED[l];
    return { l, body: t.body.replace('{email}', newEmailMasked), button: t.button };
  });
  const text = parts.map((p) => `${p.body}\n${p.button}: ${lockUrl}`).join('\n\n') + '\n';
  const blocks = parts
    .map(
      (p) => `<p style="margin:16px 0 8px;font-size:14px;line-height:1.6" lang="${p.l}">${escapeHtml(p.body)}</p>
<p style="margin:0 0 8px"><a href="${escapeHtml(lockUrl)}" style="display:inline-block;background:${color};color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 18px;border-radius:14px" lang="${p.l}">${escapeHtml(p.button)}</a></p>`,
    )
    .join('');
  return { to, subject: texts.CHANGED.en.subject, text, html: frame('en', color, texts.CHANGED.en.subject, blocks, texts.look) };
}

/** The test email of "Login and OTP": Super Admin sees that this company brings our emails. */
export function testEmail(to: string, look?: Look): EmailMessage {
  const words: Record<Locale, string> = renamed({
    en: 'This is a test email from Aangan. This email service works.',
    hi: 'यह Aangan का टेस्ट ईमेल है। यह ईमेल सेवा काम कर रही है।',
    gu: 'આ Aangan નો ટેસ્ટ ઇમેઇલ છે. આ ઇમેઇલ સેવા કામ કરે છે.',
  }, look?.name ?? null);
  const inner = LOCALE_ORDER.map((l) => `<p style="margin:0 0 10px;font-size:15px;line-height:1.6" lang="${l}">${words[l]}</p>`).join('');
  return { to, subject: renamed('Aangan test email', look?.name ?? null), text: `${LOCALE_ORDER.map((l) => words[l]).join('\n')}\n`, html: frame('en', colorOf('SITE', look), 'Test email', inner, look) };
}

const ADDED_TEXT: Record<Locale, { subject: string; body: string; how: string; note: string; button: string }> = {
  en: { subject: 'Your Aangan account is ready', body: 'The Aangan team made an account for you with this email.', how: 'There is no password: log in with this email and the code we send, or with Google. Aangan asks you once to read and accept the Terms.', note: 'You did not want an account? Do nothing: write to us and we delete it.', button: 'Log in' },
  hi: { subject: 'आपका Aangan खाता तैयार है', body: 'Aangan टीम ने इस ईमेल से आपका खाता बनाया है।', how: 'कोई पासवर्ड नहीं है: इसी ईमेल और हमारे भेजे कोड से, या Google से लॉगिन करें। पहली बार Aangan आपसे नियम पढ़कर मानने को कहेगा।', note: 'आपको खाता नहीं चाहिए? कुछ न करें, हमें लिखें, हम हटा देंगे।', button: 'लॉगिन करें' },
  gu: { subject: 'તમારું Aangan ખાતું તૈયાર છે', body: 'Aangan ટીમે આ ઇમેઇલથી તમારું ખાતું બનાવ્યું છે.', how: 'કોઈ પાસવર્ડ નથી: આ જ ઇમેઇલ અને અમે મોકલીએ તે કોડથી, અથવા Google થી લૉગિન કરો. પહેલી વાર Aangan તમને નિયમો વાંચીને સ્વીકારવા કહેશે.', note: 'તમારે ખાતું નથી જોઈતું? કંઈ ન કરો, અમને લખો, અમે કાઢી નાખીશું.', button: 'લૉગિન કરો' },
};
/** Super Admin made this account (owner, 30/12/2026). In all 3 languages: nobody knows his language yet. `url` is built by us. */
export function memberAddedEmail(to: string, url: string, texts: EmailTexts = EMAIL_TEXTS): EmailMessage {
  return linkEmail(to, url, texts.ADDED, texts.look);
}

const DATA_TEXT: Record<Locale, { subject: string; body: string; how: string; note: string; button: string }> = {
  en: { subject: 'The copy of your Aangan data is ready', body: 'You asked for a copy of your data.', how: 'Log in, open My account and tap "Download my data". It is there for 7 days.', note: 'Your data itself is never sent by email.', button: 'Open my account' },
  hi: { subject: 'आपके Aangan डेटा की कॉपी तैयार है', body: 'आपने अपने डेटा की कॉपी मांगी थी।', how: 'लॉगिन करें, मेरा खाता खोलें और "मेरा डेटा डाउनलोड करें" दबाएं। यह 7 दिन तक रहेगा।', note: 'आपका डेटा कभी ईमेल से नहीं भेजा जाता।', button: 'मेरा खाता खोलें' },
  gu: { subject: 'તમારા Aangan ડેટાની કૉપિ તૈયાર છે', body: 'તમે તમારા ડેટાની કૉપિ માંગી હતી.', how: 'લૉગિન કરો, મારું ખાતું ખોલો અને "મારો ડેટા ડાઉનલોડ કરો" દબાવો. તે 7 દિવસ રહેશે.', note: 'તમારો ડેટા ક્યારેય ઇમેઇલથી મોકલાતો નથી.', button: 'મારું ખાતું ખોલો' },
};
/** The copy of the data waits in the app (Phase 10.7); the email carries none of it. */
export function dataReadyEmail(to: string, url: string, texts: EmailTexts = EMAIL_TEXTS): EmailMessage {
  return linkEmail(to, url, texts.DATA, texts.look);
}

/** One message in all 3 languages with one button each. */
function linkEmail(to: string, url: string, words: typeof ADDED_TEXT, look: Look | undefined): EmailMessage {
  const color = colorOf('SITE', look);
  const text = LOCALE_ORDER.map((l) => `${words[l].body} ${words[l].how}\n${words[l].button}: ${url}\n${words[l].note}`).join('\n\n') + '\n';
  const blocks = LOCALE_ORDER.map(
    (l) => `<p style="margin:16px 0 8px;font-size:14px;line-height:1.6" lang="${l}"><b>${escapeHtml(words[l].body)}</b><br>${escapeHtml(words[l].how)}</p>
<p style="margin:0 0 8px"><a href="${escapeHtml(url)}" style="display:inline-block;background:${color};color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 18px;border-radius:14px" lang="${l}">${escapeHtml(words[l].button)}</a></p>
<p style="margin:0 0 8px;font-size:12.5px;line-height:1.6;color:#5F6F76" lang="${l}">${escapeHtml(words[l].note)}</p>`,
  ).join('');
  return { to, subject: words.en.subject, text, html: frame('en', color, words.en.subject, blocks, look) };
}

export interface SiteMessage {
  name: string;
  /** With +91. */
  phone: string;
  text: string;
}
/** "Contact us" of the website, for Super Admin. The words are a stranger's: always escaped, never in the subject. */
export function siteMessageEmail(to: string, { name, phone, text }: SiteMessage, look?: Look): EmailMessage {
  const color = colorOf('SITE', look);
  const title = 'Message from the website';
  const row = (label: string, value: string) => `<p style="margin:0 0 4px;font-size:12.5px;color:#5F6F76">${label}</p><p style="margin:0 0 14px;font-size:15px;font-weight:700">${value}</p>`;
  const inner = `${row('Name', escapeHtml(name))}${row('Phone', `<a href="tel:${escapeHtml(phone)}" style="color:${color}">${escapeHtml(phone)}</a>`)}
<p style="margin:0 0 4px;font-size:12.5px;color:#5F6F76">Message</p><p style="margin:0;font-size:15px;line-height:1.6;white-space:pre-wrap">${escapeHtml(text)}</p>`;
  return { to, subject: `${look?.name?.en ?? 'Aangan'}: ${title.toLowerCase()}`, text: `${title}\n\nName: ${name}\nPhone: ${phone}\n\n${text}\n`, html: frame('en', color, title, inner, look) };
}

// An invite into the team of a builder's company (Phase 6.4). All 3 languages in one email: nobody knows his language yet.
const TEAM_TEXT: Record<Locale, { subject: string; body: string; note: string; button: string; roles: Record<TeamInvite['role'], string> }> = {
  en: { subject: 'You are invited to a team on Aangan', body: '{company} has invited you to its team on Aangan as {role}. Make your own account with this email. The link works for {days} days.', note: 'Do you have an Aangan account with this email already? Then ask them to invite another email of yours. You do not know them? Do nothing.', button: 'Join the team', roles: { MANAGER: 'Manager', SALES: 'Sales' } },
  hi: { subject: 'आपको Aangan पर एक टीम में बुलाया गया है', body: '{company} ने आपको Aangan पर अपनी टीम में {role} के रूप में बुलाया है। इसी ईमेल से अपना खाता बनाएं। लिंक {days} दिन चलेगा।', note: 'इस ईमेल से पहले से Aangan खाता है? तो उनसे अपने किसी दूसरे ईमेल पर बुलाने को कहें। आप उन्हें नहीं जानते? कुछ न करें।', button: 'टीम में जुड़ें', roles: { MANAGER: 'मैनेजर', SALES: 'सेल्स' } },
  gu: { subject: 'તમને Aangan પર એક ટીમમાં બોલાવ્યા છે', body: '{company} એ તમને Aangan પર પોતાની ટીમમાં {role} તરીકે બોલાવ્યા છે. આ જ ઇમેઇલથી તમારું ખાતું બનાવો. લિંક {days} દિવસ ચાલશે.', note: 'આ ઇમેઇલથી પહેલેથી Aangan ખાતું છે? તો તેમને તમારા બીજા ઇમેઇલ પર બોલાવવા કહો. તમે તેમને ઓળખતા નથી? કંઈ ન કરો.', button: 'ટીમમાં જોડાઓ', roles: { MANAGER: 'મેનેજર', SALES: 'સેલ્સ' } },
};
export interface TeamInvite {
  /** As the owner typed it: escaped here. */
  company: string;
  role: 'MANAGER' | 'SALES';
  /** Built by us. */
  url: string;
}
export function teamInviteEmail(to: string, { company, role, url }: TeamInvite, texts: EmailTexts = EMAIL_TEXTS): EmailMessage {
  const color = colorOf('SITE', texts.look);
  const parts = LOCALE_ORDER.map((l) => {
    const t = texts.TEAM[l];
    return { l, body: fillIn(t.body, { company, role: t.roles[role], days: String(TEAM.inviteDays) }), note: t.note, button: t.button };
  });
  const text = parts.map((p) => `${p.body}\n${p.button}: ${url}\n${p.note}`).join('\n\n') + '\n';
  const blocks = parts
    .map(
      (p) => `<p style="margin:16px 0 8px;font-size:14px;line-height:1.6" lang="${p.l}">${escapeHtml(p.body)}</p>
<p style="margin:0 0 8px"><a href="${escapeHtml(url)}" style="display:inline-block;background:${color};color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 18px;border-radius:14px" lang="${p.l}">${escapeHtml(p.button)}</a></p>
<p style="margin:0 0 8px;font-size:12.5px;line-height:1.6;color:#5F6F76" lang="${p.l}">${escapeHtml(p.note)}</p>`,
    )
    .join('');
  return { to, subject: texts.TEAM.en.subject, text, html: frame('en', color, texts.TEAM.en.subject, blocks, texts.look) };
}

// Support answered (Common p4, P7; Phase 9.3). The language of a member is not stored: a line in each, his answer once.
const TICKET_TEXT: Record<Locale, { answer: string; solved: string; stars: string; again: string; button: string }> = {
  en: { answer: 'Aangan support answered your ticket {n}.', solved: 'Your ticket {n} is solved.', stars: 'Did we help you? Open the ticket and give your stars.', again: 'Still not right? Open the ticket and write. It opens again.', button: 'Open my ticket' },
  hi: { answer: 'Aangan सपोर्ट ने आपके टिकट {n} का जवाब दिया है।', solved: 'आपका टिकट {n} हल हो गया है।', stars: 'क्या मदद मिली? टिकट खोलकर अपने स्टार दें।', again: 'अब भी ठीक नहीं? टिकट खोलकर लिखें। वह फिर खुल जाएगा।', button: 'मेरा टिकट खोलें' },
  gu: { answer: 'Aangan સપોર્ટે તમારી ટિકિટ {n} નો જવાબ આપ્યો છે.', solved: 'તમારી ટિકિટ {n} ઉકેલાઈ ગઈ છે.', stars: 'શું મદદ મળી? ટિકિટ ખોલીને તમારા સ્ટાર આપો.', again: 'હજી બરાબર નથી? ટિકિટ ખોલીને લખો. તે ફરી ખૂલશે.', button: 'મારી ટિકિટ ખોલો' },
};
export interface TicketAnswer {
  number: number;
  /** What support wrote; null = solved without words. */
  words: string | null;
  solved: boolean;
  /** Built by us. */
  url: string;
}
export function ticketAnswerEmail(to: string, { number, words, solved, url }: TicketAnswer, texts: EmailTexts = EMAIL_TEXTS): EmailMessage {
  const t = texts.TICKET;
  const color = colorOf('SITE', texts.look);
  const lines = (l: Locale) => [...(words ? [t[l].answer] : []), ...(solved ? [t[l].solved, t[l].stars, t[l].again] : [])].map((line) => fillIn(line, { n: String(number) }));
  const text = `${words ? `${words}\n\n` : ''}${LOCALE_ORDER.map((l) => lines(l).join('\n')).join('\n\n')}\n\n${t.en.button}: ${url}\n`;
  const said = words ? `<p style="margin:0 0 16px;padding:12px 14px;border-radius:12px;background:#F8FAFB;font-size:15px;line-height:1.6;white-space:pre-line">${escapeHtml(words)}</p>` : '';
  const blocks = LOCALE_ORDER.map((l) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.6" lang="${l}">${lines(l).map(escapeHtml).join('<br>')}</p>`).join('');
  const button = `<p style="margin:4px 0 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:${color};color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 18px;border-radius:14px">${LOCALE_ORDER.map((l) => `<span lang="${l}">${t[l].button}</span>`).join(' · ')}</a></p>`;
  const title = `${solved ? 'Solved' : 'Answer'}: ticket ${number}`;
  return { to, subject: `${texts.look?.name?.en ?? 'Aangan'}: ${title.toLowerCase()}`, text, html: frame('en', color, title, said + blocks + button, texts.look) };
}
/** Every text of an email, by its kind. Super Admin may write each one in another way (Phase 10.11, `emailTexts`); the messages of the website for himself stay. */
export const EMAIL_TEXTS = { COMMON, ...OTP_WORDS, DEVICE: DEVICE_TEXT, CHANGED: CHANGED_TEXT, ADDED: ADDED_TEXT, DATA: DATA_TEXT, TEAM: TEAM_TEXT, TICKET: TICKET_TEXT };
export type EmailTexts = typeof EMAIL_TEXTS & { /** The branding of now (Phase 10.12). */ look?: Look };
/** One email has all three languages in it, so it has one subject: the English one. */
export const ONE_SUBJECT: readonly (keyof EmailTexts)[] = ['DEVICE', 'CHANGED', 'ADDED', 'DATA', 'TEAM'];

/** One pass: what a company calls itself is never read as another placeholder. */
const fillIn = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
