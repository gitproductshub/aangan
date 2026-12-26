'use client';

import { cleanText, isExperience, isOffice, isOfficeAddress, LIMITS, MOST_BROKER_AREAS } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BrokerFace } from '../../../components/broker/BrokerFace';
import { yearsText } from '../../../components/broker/broker-text';
import { Button } from '../../../components/Button';
import { Chip } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { smallPhoto } from '../../../lib/shrink';
import { upload } from '../../../lib/upload';
import { useUnfinished } from '../../../lib/unfinished';
import { idText } from '../_agreement/GiveToBroker';
import { Ask } from '../_property/Ask';
import { AskCard } from '../_property/AskCard';
import property from '../_property/Property.module.css';
import { nameIn, type Names } from '../_property/property-types';
import styles from './MyProfile.module.css';

/** GET /broker/profile (apps/api/src/broker/broker-profile.service.ts). */
interface Profile {
  publicId: string | null;
  /** By which other brokers find him (P4 Network); none before the first save. */
  code: number | null;
  name: string;
  city: string | null;
  office: string | null;
  address: string | null;
  years: number | null;
  photo: string | null;
  picture: string | null;
  areaIds: string[];
  sold: number;
  choices: (Names & { id: string })[];
}
interface Answers {
  office: string;
  years: string;
  address: string;
  areaIds: string[];
}
const answersOf = (p: Profile): Answers => ({ office: p.office ?? '', years: p.years === null ? '' : String(p.years), address: p.address ?? '', areaIds: p.areaIds });
const same = (a: Answers, b: Answers) => cleanText(a.office) === cleanText(b.office) && a.years === b.years && cleanText(a.address) === cleanText(b.address) && [...a.areaIds].sort().join() === [...b.areaIds].sort().join();

/** "My profile" of a broker (P4 Profile; Phase 5.1): left how everybody sees him, right what he writes. */
export function MyProfile() {
  const { messages, locale } = usePreferences();
  const t = messages.brokerProfile;
  const site = messages.site.brokers;
  const toast = useToast();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [answers, setAnswers] = useState<Answers | null>(null);
  const [failed, setFailed] = useState(false);
  const [left, setLeft] = useState<Partial<Record<keyof Answers, true>>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async (keep = false) => {
    const res = await api<Profile>('/broker/profile');
    setFailed(!res.ok);
    if (!res.ok) return;
    setProfile(res.data);
    if (!keep) setAnswers(answersOf(res.data));
  }, []);
  useEffect(() => void load(), [load]);
  const changed = profile !== null && answers !== null && !same(answers, answersOf(profile));
  useUnfinished(changed, 'page', { hold: saving });

  if (!profile || !answers) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={5} label={messages.common.loading} />;

  const { office, years, address, areaIds } = answers;
  const officeOk = isOffice(office);
  const yearsOk = years !== '' && isExperience(Number(years));
  const addressOk = isOfficeAddress(address);
  const change = (next: Partial<Answers>) => {
    setError(false);
    setAnswers({ ...answers, ...next });
  };
  const missing = [!officeOk && t.office, !yearsOk && t.years, !addressOk && t.address].filter(Boolean).join(', ');
  const full = areaIds.length >= MOST_BROKER_AREAS;
  const copy = async (code: number | null) => {
    try {
      await navigator.clipboard.writeText(String(code));
      toast(t.idCopied);
    } catch {
      toast(messages.agreement.wrong.FAIL);
    }
  };
  const save = async () => {
    setSaving(true);
    const res = await api('/broker/profile', { method: 'POST', body: { office, years: Number(years), address: cleanText(address) || null, areaIds } });
    if (res.ok) await load();
    setSaving(false);
    setError(!res.ok);
    if (res.ok) toast(t.saved);
  };

  return (
    <div className={styles.page}>
      <section className={`${property.card} ${styles.look}`} aria-label={t.look}>
        <p className={styles.lookTitle}>{t.look}</p>
        <Picture profile={profile} onChange={() => load(true)} />
        <h2 className={styles.name}>{profile.name}</h2>
        <p className={styles.sub}>{[profile.city, officeOk && cleanText(office)].filter(Boolean).join('  ·  ')}</p>
        <Link href="/app/account" className={styles.change}>
          {t.change}
        </Link>
        <dl className={styles.numbers}>
          <div>
            <dt>{site.soldName}</dt>
            <dd>{profile.sold}</dd>
          </div>
          <div>
            <dt>{site.experience}</dt>
            <dd>{yearsOk ? yearsText(Number(years), site) : '-'}</dd>
          </div>
        </dl>
        {profile.code ? (
          <div className={styles.id}>
            <p>
              {t.idTitle}
              <b>{idText(profile.code)}</b>
              <span>{t.idSub}</span>
            </p>
            <button type="button" onClick={() => void copy(profile.code)}>
              {t.idCopy}
            </button>
          </div>
        ) : null}
        {profile.publicId ? (
          <div className={styles.open}>
            <p>{t.open}</p>
            <Link href={`/brokers/${profile.publicId}`} prefetch={false}>
              {t.openSee}
              <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
            </Link>
          </div>
        ) : (
          <p className={styles.shut}>{t.shut}</p>
        )}
      </section>

      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (!missing && changed && !saving) void save();
        }}
      >
        <div className={styles.two}>
          <Ask title={t.office} star>
            <TextField
              label={t.office}
              className={property.bare}
              value={office}
              maxLength={LIMITS.office}
              autoComplete="organization"
              onChange={(e) => change({ office: e.target.value })}
              onBlur={() => setLeft({ ...left, office: true })}
              error={left.office && !officeOk ? t.officeHint : undefined}
            />
          </Ask>
          <Ask title={t.years} star>
            <TextField
              label={t.years}
              className={property.bare}
              value={years}
              inputMode="numeric"
              maxLength={2}
              autoComplete="off"
              onChange={(e) => change({ years: e.target.value.replace(/\D/g, '') })}
              onBlur={() => setLeft({ ...left, years: true })}
              error={left.years && !yearsOk ? t.yearsHint : undefined}
            />
          </Ask>
        </div>
        <Ask title={t.areas} region side={areaIds.length ? <span className={styles.count}>{fill(t.count, { n: areaIds.length })}</span> : null}>
          <p className={property.hint}>{profile.choices.length ? fill(t.areasSub, { n: MOST_BROKER_AREAS }) : t.noAreas}</p>
          {profile.choices.length ? (
            <div role="group" aria-label={t.areas} className={styles.areas}>
              {profile.choices.map((a) => {
                const on = areaIds.includes(a.id);
                return (
                  <Chip key={a.id} selected={on} disabled={full && !on} onClick={() => change({ areaIds: on ? areaIds.filter((id) => id !== a.id) : [...areaIds, a.id] })}>
                    {nameIn(a, locale)}
                  </Chip>
                );
              })}
            </div>
          ) : null}
          {full ? <p className={property.leftLine}>{t.areasFull}</p> : null}
        </Ask>
        <Ask title={t.address}>
          <TextField
            label={t.address}
            className={property.bare}
            value={address}
            maxLength={LIMITS.address}
            autoComplete="off"
            onChange={(e) => change({ address: e.target.value })}
            onBlur={() => setLeft({ ...left, address: true })}
            help={t.optional}
            error={left.address && !addressOk ? t.addressHint : undefined}
          />
        </Ask>
        <section className={`${property.card} ${property.foot}`}>
          {error ? (
            <OneLine className={property.wrongLine} role="alert">
              {t.fail}
            </OneLine>
          ) : missing ? (
            <OneLine className={property.leftLine} role="status">
              {fill(t.missing, { x: missing })}
            </OneLine>
          ) : (
            <p className={property.hint}>{t.note}</p>
          )}
          <Button type="submit" fullWidth disabled={!!missing || !changed || saving} aria-busy={saving}>
            {t.save}
          </Button>
        </section>
      </form>
    </div>
  );
}

/** The picture goes up at once, apart from the rest of the form; taken away it can come back with "Undo". */
function Picture({ profile, onChange }: { profile: Profile; onChange: () => Promise<void> }) {
  const { messages } = usePreferences();
  const t = messages.brokerProfile;
  const toast = useToast();
  const box = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const send = async (file: Blob, done: string) => {
    setBusy(true);
    const res = await upload<{ photo: string }>('/broker/profile/photo', await smallPhoto(file), () => undefined);
    if (res.ok) await onChange();
    setBusy(false);
    toast(res.ok ? done : res.error.code === 'FILE_NOT_PHOTO' ? t.notPhoto : t.photoFail);
  };
  const remove = async (): Promise<string | null> => {
    // Kept in this window for "Undo".
    const before = await fetch(profile.picture ?? '')
      .then((r) => (r.ok ? r.blob() : null))
      .catch(() => null);
    const res = await api('/broker/profile/photo/remove', { method: 'POST', body: {} });
    if (!res.ok) return t.photoFail;
    await onChange();
    setAsking(false);
    toast(t.photoGone, before ? () => void send(before, messages.common.undone) : undefined);
    return null;
  };
  return (
    <div className={styles.picture}>
      <BrokerFace name={profile.name} photo={profile.picture} className={styles.face} />
      <div className={styles.pictureDo}>
        <button type="button" disabled={busy} aria-busy={busy} onClick={() => box.current?.click()}>
          {busy ? t.photoWait : profile.photo ? t.newPhoto : t.addPhoto}
        </button>
        {profile.photo && !busy ? (
          <button type="button" className={styles.off} onClick={() => setAsking(true)}>
            {t.photoOff}
          </button>
        ) : null}
        <input
          ref={box}
          type="file"
          accept="image/*"
          hidden
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // The same file may be chosen again.
            e.target.value = '';
            if (file) void send(file, t.photoSaved);
          }}
        />
      </div>
      {asking ? <AskCard danger {...t.photoAsk} button={t.photoOff} yes={remove} onClose={() => setAsking(false)} /> : null}
    </div>
  );
}
