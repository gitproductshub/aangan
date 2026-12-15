'use client';

import { useState } from 'react';
import { Button } from '../../components/Button';
import { Captcha } from '../../components/Captcha';
import { usePreferences } from '../../components/PreferencesProvider';
import { TextField } from '../../components/TextField';
import { useToast } from '../../components/Toast';
import { api } from '../../lib/api';
import { otpErrorText } from '../../lib/otp-errors';

/** Phase 1.4 test box: real email OTP through the owner's SMTP server, behind the captcha. Only on /design. */
export function OtpTester() {
  const { messages, locale } = usePreferences();
  const t = messages.otp;
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [verified, setVerified] = useState(false);

  const send = async () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError(t.emailInvalid);
    setBusy(true);
    setError(undefined);
    const res = await api('/otp/email/send', {
      method: 'POST',
      body: { email: email.trim(), purpose: 'login', locale, captchaToken: token ?? '' },
    });
    setBusy(false);
    setResetKey((k) => k + 1); // a captcha token works only once
    if (!res.ok) return setError(otpErrorText(t, res));
    setSent(true);
    setVerified(false);
    setCode('');
    toast(t.codeSentTo);
  };

  const verify = async () => {
    setBusy(true);
    setError(undefined);
    const res = await api('/otp/email/verify', { method: 'POST', body: { email: email.trim(), purpose: 'login', code } });
    setBusy(false);
    if (!res.ok) return setError(otpErrorText(t, res));
    setVerified(true);
    toast(t.verified);
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <TextField
        label={messages.design.email}
        type="email"
        autoComplete="email"
        placeholder="ramesh@gmail.com"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setSent(false);
        }}
        error={!sent ? error : undefined}
      />
      <Captcha onToken={setToken} resetKey={resetKey} />
      <Button fullWidth disabled={busy || token === null} onClick={send}>
        {sent ? t.resend : t.sendOtp}
      </Button>
      {sent ? (
        <>
          <TextField
            label={t.enterCode}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="••••••"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
            help={verified ? t.verified : t.codeSentTo}
            error={error}
          />
          <Button variant="secondary" fullWidth disabled={busy || code.length !== 6 || verified} onClick={verify}>
            {verified ? t.verified : t.verify}
          </Button>
        </>
      ) : null}
    </div>
  );
}
