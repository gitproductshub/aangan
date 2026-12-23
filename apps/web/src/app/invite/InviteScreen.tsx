'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { cleanInviteInput, isInviteCode, LIMITS } from '@aangan/validation';
import { Brand } from '../../components/Brand';
import { Button } from '../../components/Button';
import { LanguageSwitch } from '../../components/LanguageSwitch';
import { OneLine } from '../../components/OneLine';
import { usePreferences } from '../../components/PreferencesProvider';
import { TextField } from '../../components/TextField';
import { ThemeToggle } from '../../components/ThemeToggle';
import { fill } from '../../i18n/config';
import page from '../lock/Lock.module.css';
import styles from './Invite.module.css';
import { askInvite, daysOf, type InviteOffer, inviteRole } from './InviteStrip';

/** Demo invite: says what it gives, then the normal registration with the role chosen. Without a code: a box to type it. */
export function InviteScreen() {
  const { messages, locale } = usePreferences();
  const t = messages.invite;
  const router = useRouter();
  const [code, setCode] = useState('');
  const [offer, setOffer] = useState<InviteOffer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = async (value: string) => {
    setBusy(true);
    setError(null);
    const found = await askInvite(value);
    setBusy(false);
    if (!('error' in found)) return setOffer(found);
    setError(found.error === 'INVITE_NOT_VALID' ? messages.invite.wrong : found.error === 'NETWORK' ? messages.otp.network : messages.admin.failed);
  };
  useEffect(() => {
    const given = cleanInviteInput(new URL(window.location.href).searchParams.get('code'));
    setCode(given);
    if (isInviteCode(given)) void ask(given);
    // Once, with the code of the link.
  }, []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (isInviteCode(code) && !busy) void ask(code);
  };

  return (
    <div className={page.root} data-surface="panel">
      <header className={page.header}>
        <Brand />
        <div className={page.headerRight}>
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </header>
      <main className={page.main}>
        <div className={page.card}>
          <h1 className={page.title}>{offer ? t.title : t.askTitle}</h1>
          {offer ? (
            <>
              <p className={styles.big}>{fill(t.gives, { r: inviteRole(messages, offer.role), d: daysOf(offer.days, locale) })}</p>
              <p className={page.sub}>{t.sub}</p>
              <Button fullWidth onClick={() => router.push(`/register?invite=${offer.code}`)}>
                {t.go}
              </Button>
            </>
          ) : (
            <form className={styles.form} onSubmit={submit} noValidate>
              <TextField
                label={t.code}
                value={code}
                placeholder="ABCDE FGHJK"
                autoComplete="off"
                autoCapitalize="characters"
                maxLength={LIMITS.inviteCode + 6}
                onChange={(e) => {
                  setCode(cleanInviteInput(e.target.value));
                  setError(null);
                }}
              />
              {error ? <OneLine className={page.error}>{error}</OneLine> : null}
              <Button type="submit" fullWidth disabled={!isInviteCode(code) || busy} aria-busy={busy}>
                {t.check}
              </Button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
