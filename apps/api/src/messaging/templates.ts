import type { Locale } from '../common/locale.js';
import type { EmailMessage } from './messaging.types.js';

// OTP email in the member's language. The code is the only changing part, so no HTML escaping issue.
const TEXT: Record<Locale, { subject: string; intro: string; valid: string; never: string; ignore: string }> = {
  en: {
    subject: 'Your Aangan code: {code}',
    intro: 'Your Aangan code is',
    valid: 'It is valid for 5 minutes.',
    never: 'Do not share this code with anyone. Aangan will never ask you for it.',
    ignore: 'If you did not ask for this code, you can ignore this email.',
  },
  hi: {
    subject: 'आपका Aangan कोड: {code}',
    intro: 'आपका Aangan कोड है',
    valid: 'यह 5 मिनट तक मान्य है।',
    never: 'यह कोड किसी को न बताएं। Aangan आपसे यह कोड कभी नहीं मांगेगा।',
    ignore: 'अगर आपने यह कोड नहीं मांगा, तो इस ईमेल को अनदेखा करें।',
  },
  gu: {
    subject: 'તમારો Aangan કોડ: {code}',
    intro: 'તમારો Aangan કોડ છે',
    valid: 'તે 5 મિનિટ સુધી માન્ય છે.',
    never: 'આ કોડ કોઈને ન કહો. Aangan તમારી પાસે આ કોડ ક્યારેય નહીં માંગે.',
    ignore: 'જો તમે આ કોડ માંગ્યો ન હોય, તો આ ઇમેઇલને અવગણો.',
  },
};

export function otpEmail(to: string, code: string, locale: Locale): EmailMessage {
  if (!/^\d{6}$/.test(code)) throw new Error('OTP code must be 6 digits');
  const t = TEXT[locale];
  const text = `${t.intro}: ${code}\n\n${t.valid}\n${t.never}\n\n${t.ignore}\n`;
  const html = `<!doctype html><html lang="${locale}"><body style="margin:0;background:#F3F6F8;font-family:'Plus Jakarta Sans',Arial,sans-serif;color:#111A1E">
<div style="max-width:480px;margin:0 auto;padding:24px 16px">
<div style="background:#FFFFFF;border:1px solid #E3EAEE;border-radius:22px;padding:24px">
<p style="margin:0;font-size:21px;font-weight:800;letter-spacing:-0.5px">Aangan</p>
<p style="margin:18px 0 6px;font-size:15px;color:#5F6F76">${t.intro}</p>
<p style="margin:0;font-size:32px;font-weight:800;letter-spacing:8px;color:#00838F">${code}</p>
<p style="margin:16px 0 0;font-size:14px;line-height:1.6">${t.valid}<br>${t.never}</p>
<p style="margin:16px 0 0;font-size:12.5px;color:#5F6F76">${t.ignore}</p>
</div></div></body></html>`;
  return { to, subject: t.subject.replace('{code}', code), text, html };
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
export function newDeviceEmail(to: string, deviceKind: 'PHONE' | 'COMPUTER', label: string, lockUrl: string): EmailMessage {
  const parts = LOCALE_ORDER.map((l) => {
    const t = DEVICE_TEXT[l];
    return { l, body: t.body.replace('{kind}', KIND_WORD[l][deviceKind]).replace('{label}', label), button: t.button };
  });
  const text = parts.map((p) => `${p.body}\n${p.button}: ${lockUrl}`).join('\n\n') + '\n';
  const blocks = parts
    .map(
      (p) => `<p style="margin:16px 0 8px;font-size:14px;line-height:1.6" lang="${p.l}">${escapeHtml(p.body)}</p>
<p style="margin:0 0 8px"><a href="${escapeHtml(lockUrl)}" style="display:inline-block;background:#00838F;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 18px;border-radius:14px" lang="${p.l}">${p.button}</a></p>`,
    )
    .join('');
  const html = `<!doctype html><html><body style="margin:0;background:#F3F6F8;font-family:'Plus Jakarta Sans',Arial,sans-serif;color:#111A1E">
<div style="max-width:480px;margin:0 auto;padding:24px 16px"><div style="background:#FFFFFF;border:1px solid #E3EAEE;border-radius:22px;padding:24px">
<p style="margin:0;font-size:21px;font-weight:800;letter-spacing:-0.5px">Aangan</p>${blocks}</div></div></body></html>`;
  return { to, subject: DEVICE_TEXT.en.subject, text, html };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
