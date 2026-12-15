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
