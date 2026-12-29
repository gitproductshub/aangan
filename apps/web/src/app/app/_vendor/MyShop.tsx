'use client';

import { areShopHours, cleanText, isOfficeAddress, isShop, LIMITS, MOST_SHOP_AREAS, MOST_SHOP_CATEGORIES, SHOP_HOUR_STEP } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useRef, useState } from 'react';
import { BrokerFace } from '../../../components/broker/BrokerFace';
import { Button } from '../../../components/Button';
import { Chip } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { WEEK } from '../../../components/vendor/shop-look';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { minuteText, weekdayText } from '../../../lib/date';
import { useUnfinished } from '../../../lib/unfinished';
import { useRefresh } from '../_admin/useRefresh';
import look from '../_broker/MyProfile.module.css';
import { Ask } from '../_property/Ask';
import { OnePicture } from '../_property/OnePicture';
import { PinBox } from '../_property/PinBox';
import property from '../_property/Property.module.css';
import { nameIn } from '../_property/property-types';
import styles from './MyShop.module.css';
import { BadgeBox } from './BadgeBox';
import type { Choice, OwnShop } from './vendor-types';

type Answers = Pick<OwnShop, 'opensAt' | 'closesAt' | 'closedDays' | 'pin' | 'categoryIds' | 'areaIds'> & { name: string; address: string };
const answersOf = (s: OwnShop): Answers => ({ name: s.name ?? '', address: s.address ?? '', opensAt: s.opensAt, closesAt: s.closesAt, closedDays: s.closedDays, pin: s.pin, categoryIds: s.categoryIds, areaIds: s.areaIds });
/** The same answers, however they are written or in which order they were tapped. */
const plain = ({ name, address, pin, closedDays, categoryIds, areaIds, ...hours }: Answers) => JSON.stringify([cleanText(name), cleanText(address), hours.opensAt, hours.closesAt, pin?.lat, pin?.lng, ...[closedDays, categoryIds, areaIds].map((list) => [...list].sort())]);
const TIMES = Array.from({ length: 1440 / SHOP_HOUR_STEP + 1 }, (_, i) => i * SHOP_HOUR_STEP);

/** "My shop" of a vendor (P6 Business profile, category and service area; Phase 8.1): left how everybody sees it, right what he writes. */
export function MyShop() {
  const { messages, locale } = usePreferences();
  const t = messages.myShop;
  const toast = useToast();
  const [shop, setShop] = useState<OwnShop | null>(null);
  const [answers, setAnswers] = useState<Answers | null>(null);
  const [failed, setFailed] = useState(false);
  const [left, setLeft] = useState<{ name?: true; address?: true }>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async (keep = false) => {
    const res = await api<OwnShop>('/vendor/shop');
    setFailed(!res.ok);
    if (!res.ok) return;
    setShop(res.data);
    if (!keep) setAnswers(answersOf(res.data));
  }, []);
  const changed = shop !== null && answers !== null && plain(answers) !== plain(answersOf(shop));
  // The badge was given or refused meanwhile: it shows at once, and nothing typed is lost.
  const typed = useRef(false);
  typed.current = changed;
  useRefresh(useCallback(() => load(typed.current), [load]));
  useUnfinished(changed, 'page', { hold: saving });

  if (!shop || !answers) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={5} label={messages.common.loading} />;

  const { name, address, opensAt, closesAt, closedDays, categoryIds, areaIds } = answers;
  const [nameOk, addressOk, hoursOk] = [isShop(name), isOfficeAddress(address), areShopHours(opensAt, closesAt)];
  const change = (next: Partial<Answers>) => {
    setError(false);
    setAnswers({ ...answers, ...next });
  };
  const flip = <T,>(list: T[], one: T) => (list.includes(one) ? list.filter((x) => x !== one) : [...list, one]);
  const missing = [!nameOk && t.name, !categoryIds.length && t.categoriesShort, !hoursOk && t.hours, !addressOk && t.address].filter(Boolean).join(', ');
  const losesBadge = !!(shop.badge.verified ?? shop.badge.waiting) && (cleanText(name) !== shop.name || cleanText(address) !== shop.address);
  const chosen = shop.categories.filter((c) => categoryIds.includes(c.id));
  const save = async () => {
    setSaving(true);
    const res = await api('/vendor/shop', { method: 'POST', body: { ...answers, name, address: cleanText(address) || null, closedDays: opensAt === null ? [] : closedDays } });
    if (res.ok) await load();
    setSaving(false);
    setError(!res.ok);
    if (res.ok) toast(t.saved);
  };
  const time = (key: 'opensAt' | 'closesAt', label: string) => (
    <label className={styles.time}>
      {label}
      <select data-field value={answers[key] ?? ''} onChange={(e) => change({ [key]: e.target.value === '' ? null : Number(e.target.value) })}>
        <option value="">{t.noTime}</option>
        {TIMES.filter((m) => (key === 'opensAt' ? m < 1440 : m > (opensAt ?? 0))).map((m) => (
          <option key={m} value={m}>
            {minuteText(m)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className={look.page}>
      <section className={`${property.card} ${look.look}`} aria-label={t.look}>
        <p className={look.lookTitle}>{t.look}</p>
        <div className={look.picture}>
          <BrokerFace name={nameOk ? cleanText(name) : t.name} photo={shop.picture} className={look.face} />
          <OnePicture path="/vendor/shop/photo" picture={shop.picture} words={t.photo} onChange={() => load(true)} />
        </div>
        <h2 className={look.name}>{nameOk ? cleanText(name) : t.noName}</h2>
        <p className={look.sub}>{chosen.map((c) => nameIn(c, locale)).join('  ·  ')}</p>
        <p className={look.sub}>{[shop.city, opensAt !== null && closesAt !== null && fill(t.fromTo, { a: minuteText(opensAt), b: minuteText(closesAt) })].filter(Boolean).join('  ·  ')}</p>
        <Link href="/app/account" className={look.change}>
          {t.cityChange}
        </Link>
        {shop.publicId ? (
          <div className={look.open}>
            <p>{t.open}</p>
            <Link href={`/vendors/${shop.publicId}`} prefetch={false}>
              {t.openSee}
              <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
            </Link>
          </div>
        ) : (
          <p className={look.shut}>{t.shut}</p>
        )}
        <BadgeBox shop={shop} unsaved={changed} onChanged={() => load(true)} />
      </section>

      <form
        className={look.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (!missing && changed && !saving) void save();
        }}
      >
        <Ask title={t.name} star>
          <TextField label={t.name} className={property.bare} value={name} maxLength={LIMITS.shop} autoComplete="organization" onChange={(e) => change({ name: e.target.value })} onBlur={() => setLeft({ ...left, name: true })} error={left.name && !nameOk ? t.nameHint : undefined} />
        </Ask>
        <Ask title={t.categories} star region side={<Count n={categoryIds.length} />}>
          <p className={property.hint}>{fill(t.categoriesSub, { n: MOST_SHOP_CATEGORIES })}</p>
          <Chips label={t.categories} whole choices={shop.categories} on={categoryIds} most={MOST_SHOP_CATEGORIES} onTap={(id) => change({ categoryIds: flip(categoryIds, id) })} />
        </Ask>
        <Ask title={t.hours} region>
          <div className={styles.times}>
            {time('opensAt', t.opens)}
            {time('closesAt', t.closes)}
          </div>
          {!hoursOk ? <p className={property.leftLine}>{t.hoursHint}</p> : null}
          {opensAt !== null || closesAt !== null ? (
            <div>
              <p className={styles.label}>{t.closedOn}</p>
              <div role="group" aria-label={t.closedOn} className={look.areas}>
                {WEEK.map((d) => (
                  <Chip key={d} selected={closedDays.includes(d)} disabled={closedDays.length === 6 && !closedDays.includes(d)} onClick={() => change({ closedDays: flip(closedDays, d) })}>
                    {weekdayText(d, locale)}
                  </Chip>
                ))}
              </div>
            </div>
          ) : null}
        </Ask>
        <Ask title={t.areas} region side={<Count n={areaIds.length} />}>
          <p className={property.hint}>{shop.areas.length ? fill(t.areasSub, { n: MOST_SHOP_AREAS }) : t.noAreas}</p>
          <Chips label={t.areas} choices={shop.areas} on={areaIds} most={MOST_SHOP_AREAS} onTap={(id) => change({ areaIds: flip(areaIds, id) })} />
        </Ask>
        <Ask title={t.address}>
          <TextField label={t.address} className={property.bare} value={address} maxLength={LIMITS.address} autoComplete="off" onChange={(e) => change({ address: e.target.value })} onBlur={() => setLeft({ ...left, address: true })} help={t.addressSub} error={left.address && !addressOk ? t.addressHint : undefined} />
        </Ask>
        <Ask title={t.pin} region>
          <PinBox pin={answers.pin} city={shop.city} help={t.pinSub} onChange={(pin) => change({ pin })} />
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
          ) : losesBadge ? (
            <p className={property.hint}>{t.badge.goes}</p>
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

function Count({ n }: { n: number }) {
  const t = usePreferences().messages.myShop;
  return n ? <span className={look.count}>{fill(t.count, { n })}</span> : null;
}
/** Many small choices, up to so many. */
function Chips({ label, whole, choices, on, most, onTap }: { label: string; /** All in sight: nothing scrolls inside. */ whole?: boolean; choices: Choice[]; on: string[]; most: number; onTap: (id: string) => void }) {
  const { messages, locale } = usePreferences();
  if (!choices.length) return null;
  const full = on.length >= most;
  return (
    <>
      <div role="group" aria-label={label} className={whole ? `${look.areas} ${styles.whole}` : look.areas}>
        {choices.map((c) => (
          <Chip key={c.id} selected={on.includes(c.id)} disabled={full && !on.includes(c.id)} onClick={() => onTap(c.id)}>
            {nameIn(c, locale)}
          </Chip>
        ))}
      </div>
      {full ? <p className={property.leftLine}>{messages.myShop.full}</p> : null}
    </>
  );
}
