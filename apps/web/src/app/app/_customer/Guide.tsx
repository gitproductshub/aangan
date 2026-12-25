'use client';

import { CUSTOMER_KINDS, CUSTOMER_MODES, cleanText, type CustomerKind, type CustomerMode, isCity, LIMITS } from '@aangan/validation';
import Link from 'next/link';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useMember } from '../member-context';
import styles from './Guide.module.css';
import { FirstBack, StepBack } from './GuideBack';
import { type CustomerStart, KIND_ICON, MODE_ICON, modeFor } from './customer-types';

const PHONE = 'M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5-2.5l5 2v4a2 2 0 0 1-2 2a16 16 0 0 1-15-15a2 2 0 0 1 2-2';
const PIN = 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5z';
const TICK = 'M5 12l5 5l10-10';
const STEPS = 4;
/** More cities than this are typed: the screen stays short. */
const CHIPS = 8;

interface Answers {
  step: number;
  kinds: CustomerKind[];
  city: string;
}
interface Place {
  id: string;
  en: string;
  hi: string | null;
  gu: string | null;
}
/**
 * "Change number" opens Manage account: the answers so far wait here, in this tab for this login only, also when the phone loads the page
 * again meanwhile. Coming back opens the same question (owner, 25/12/2026).
 */
const KEPT = 'aangan.guide';
interface Kept {
  memberId: string;
  /** The first time, or opened with "Change". */
  first: boolean;
  answers: Answers;
}
function keep(kept: Kept | null): void {
  try {
    if (kept) sessionStorage.setItem(KEPT, JSON.stringify(kept));
    else sessionStorage.removeItem(KEPT);
  } catch {
    // No storage in this browser: the questions start again.
  }
}
function keptAnswers(memberId: string, first: boolean): Answers | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null') as Kept | null;
    return kept?.memberId === memberId && kept.first === first ? kept.answers : null;
  } catch {
    return null;
  }
}

/** "Change number" was tapped in the middle of "Change": Home opens the questions again. */
export const wasChanging = (memberId: string): boolean => keptAnswers(memberId, false) !== null;

/**
 * The first-time help of a customer (P5 Onboarding "aap kaun ho, shehar, phone"; Common p4 "ek sawaal ek screen, Step 2 / 4").
 * Everybody answers them once: no Skip (owner, 25/12/2026); Log out stays in the menu. "Change" on Home opens them again, with Cancel.
 */
export function Guide({ start, first, onDone, onClose }: { start: CustomerStart; first: boolean; onDone: (next: Partial<CustomerStart>) => void; onClose: () => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.customer;
  const memberId = useMember().id;
  const [answers, setAnswers] = useState<Answers>(() => (keptAnswers(memberId, first) ?? { step: 1, kinds: start.kinds, city: start.city ?? '' }));
  const [places, setPlaces] = useState<Place[]>([]);
  const [leftCity, setLeftCity] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { step, kinds } = answers;
  const city = cleanText(answers.city);
  const cityOk = isCity(city);
  const change = (next: Partial<Answers>) => {
    setFailed(false);
    setAnswers((a) => ({ ...a, ...next }));
  };
  const before = () => change({ step: step - 1 });

  useEffect(() => {
    // Opened with "Change": only "Change number" keeps them.
    keep(first ? { memberId, first, answers } : null);
  }, [first, memberId, answers]);
  useEffect(() => {
    void api<Place[]>('/lists/CITY').then((res) => res.ok && setPlaces(res.data));
  }, []);
  // The next question starts at its title, also for a screen reader.
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    title.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);

  const send = async (path: string, body: object, next: Partial<CustomerStart>) => {
    setBusy(true);
    const res = await api(path, { method: 'POST', body });
    setBusy(false);
    if (!res.ok) return setFailed(true);
    keep(null);
    onDone(next);
  };
  const finish = (mode: CustomerMode) => void send('/customer/answers', { kinds, city, mode }, { kinds, city, mode });
  const pickKind = (kind: CustomerKind) => change({ kinds: CUSTOMER_KINDS.filter((k) => (k === kind) !== kinds.includes(k)) });
  // A city of the list is a button; every other one is typed, and Aangan is not there yet.
  const has = (p: Place, fits: (name: string) => boolean) => [p.en, p.hi, p.gu].some((n) => n && fits(n.toLowerCase()));
  const known = places.find((p) => has(p, (n) => n === city.toLowerCase()));
  const near = places.length > CHIPS && city && !known ? places.filter((p) => has(p, (n) => n.includes(city.toLowerCase()))).slice(0, CHIPS) : [...(known ? [known] : []), ...places.filter((p) => p !== known)].slice(0, CHIPS);
  const name = (p: Place) => (locale === 'en' ? p.en : (p[locale] ?? p.en));

  const back = (
    <Button variant="secondary" className={styles.back} disabled={busy} onClick={before}>
      {t.back}
    </Button>
  );
  const next = (label: string, ready = true) => (
    <Button className={styles.next} disabled={!ready || busy} onClick={() => change({ step: step + 1 })}>
      {label}
    </Button>
  );
  const page: { title: string; sub: string; body: ReactNode; buttons: ReactNode } = {
    1: {
      title: t.who,
      sub: t.whoSub,
      body: (
        <div role="group" aria-label={t.who} className={styles.kinds}>
          {CUSTOMER_KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={kinds.includes(k)} className={styles.kind} onClick={() => pickKind(k)}>
              <span className={styles.picture}>
                <Icon path={KIND_ICON[k]} size={28} strokeWidth={1.7} />
              </span>
              <span className={styles.words}>
                <b>{t.kinds[k][0]}</b>
                <span>{t.kinds[k][1]}</span>
              </span>
              <span className={styles.tick}>
                <Icon path={TICK} size={13} strokeWidth={3.2} />
              </span>
            </button>
          ))}
        </div>
      ),
      buttons: next(t.next, kinds.length > 0),
    },
    2: {
      title: t.city,
      sub: t.citySub,
      body: (
        <>
          {places.length > 0 ? (
            <div role="group" aria-label={t.city} className={styles.places}>
              {near.map((p) => (
                <button key={p.id} type="button" aria-pressed={p === known} className={styles.place} onClick={() => change({ city: p.en })}>
                  <Icon path={PIN} size={17} strokeWidth={1.9} />
                  {name(p)}
                </button>
              ))}
            </div>
          ) : null}
          <TextField
            label={t.cityLabel}
            value={answers.city}
            maxLength={LIMITS.city}
            autoComplete="address-level2"
            onChange={(e) => change({ city: e.target.value })}
            onBlur={() => setLeftCity(true)}
            onKeyDown={(e) => e.key === 'Enter' && cityOk && change({ step: 3 })}
            error={leftCity && !cityOk ? messages.settings.cityHint : undefined}
          />
          {cityOk && places.length > 0 && !known ? (
            <p ref={(el) => el?.scrollIntoView?.({ block: 'nearest' })} className={styles.soon} role="status">
              <Icon path={PIN} size={17} strokeWidth={1.9} />
              {t.cityWaits}
            </p>
          ) : null}
        </>
      ),
      buttons: (
        <>
          {back}
          {next(t.next, cityOk)}
        </>
      ),
    },
    3: {
      title: t.phone,
      sub: t.phoneSub,
      body: (
        <div className={styles.phone}>
          <span className={styles.picture}>
            <Icon path={PHONE} size={26} strokeWidth={1.8} />
          </span>
          <b>{start.phoneMasked ?? t.phoneNone}</b>
          <Link href="/app/account" className={styles.other} onClick={() => keep({ memberId, first, answers })}>
            {t.phoneChange}
            <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
          </Link>
        </div>
      ),
      buttons: (
        <>
          {back}
          {next(start.phoneMasked ? t.phoneYes : t.next)}
        </>
      ),
    },
    4: {
      title: t.start,
      sub: t.startSub,
      body: (
        <div className={styles.starts}>
          {CUSTOMER_MODES.map((m) => (
            <button key={m} type="button" disabled={busy} className={m === modeFor(kinds) ? `${styles.startAt} ${styles.likely}` : styles.startAt} onClick={() => finish(m)}>
              <span className={styles.picture}>
                <Icon path={MODE_ICON[m]} size={26} strokeWidth={1.8} />
              </span>
              <span className={styles.words}>
                <b>{t.modes[m]}</b>
                <span>{t.starts[m]}</span>
              </span>
              <Icon path={ICON.chevronRight} size={20} strokeWidth={2.2} />
            </button>
          ))}
        </div>
      ),
      buttons: back,
    },
  }[step as 1 | 2 | 3 | 4];

  const changed = kinds.join() !== start.kinds.join() || city !== (start.city ?? '');
  return (
    <section className={styles.guide} aria-label={page.title}>
      {step > 1 ? <StepBack key={step} onBack={before} /> : first ? null : <FirstBack changed={changed} onClose={onClose} />}
      <div className={styles.top}>
        <span className={styles.count}>{fill(t.step, { n: step, total: STEPS })}</span>
        {first ? null : (
          <button type="button" className={styles.skip} disabled={busy} onClick={onClose}>
            {messages.common.cancel}
          </button>
        )}
      </div>
      <div className={styles.bar} aria-hidden="true">
        {Array.from({ length: STEPS }, (_, i) => (
          <span key={i} className={i < step ? styles.full : undefined} />
        ))}
      </div>
      <h2 ref={title} tabIndex={-1} className={styles.title}>
        {page.title}
      </h2>
      <p className={styles.sub}>{page.sub}</p>
      {page.body}
      {failed ? <OneLine className={styles.failed}>{t.saveFail}</OneLine> : null}
      <div className={styles.buttons}>{page.buttons}</div>
    </section>
  );
}
