'use client';

import { cleanText, isCompany, isCompanyAbout, isOfficeAddress, isSinceYear, LIMITS } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { CompanyHead } from '../../../components/company/CompanyHead';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useUnfinished } from '../../../lib/unfinished';
import { Ask } from '../_property/Ask';
import { OnePicture } from '../_property/OnePicture';
import property from '../_property/Property.module.css';
import { useMember } from '../member-context';
import { type Rera, ReraRow } from '../ReraRow';
import styles from './MyCompany.module.css';

/** GET /builder/company (apps/api/src/builder/company.service.ts). */
export interface Company {
  publicId: string | null;
  name: string | null;
  since: number | null;
  about: string | null;
  address: string | null;
  city: string | null;
  logo: string | null;
  banner: string | null;
  rera: Rera;
}
interface Answers {
  name: string;
  since: string;
  about: string;
  address: string;
}
const answersOf = (c: Company): Answers => ({ name: c.name ?? '', since: c.since === null ? '' : String(c.since), about: c.about ?? '', address: c.address ?? '' });
const same = (a: Answers, b: Answers) => cleanText(a.name) === cleanText(b.name) && a.since === b.since && a.about.trim() === b.about.trim() && cleanText(a.address) === cleanText(b.address);

/** "My company" of a builder (P2 Company; Phase 6.1) and of a developer (P3 Company; Phase 7.1): on top the page as everybody sees it, with its pictures; below what is written about it. */
export function MyCompany() {
  const { messages } = usePreferences();
  const t = messages.myCompany;
  const common = messages.brokerProfile;
  const developer = useMember().role === 'DEVELOPER';
  const toast = useToast();
  const [company, setCompany] = useState<Company | null>(null);
  const [answers, setAnswers] = useState<Answers | null>(null);
  const [failed, setFailed] = useState(false);
  const [left, setLeft] = useState<Partial<Record<keyof Answers, true>>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async (keep = false) => {
    const res = await api<Company>('/builder/company');
    setFailed(!res.ok);
    if (!res.ok) return;
    setCompany(res.data);
    if (!keep) setAnswers(answersOf(res.data));
  }, []);
  useEffect(() => void load(), [load]);
  const changed = company !== null && answers !== null && !same(answers, answersOf(company));
  useUnfinished(changed, 'page', { hold: saving });

  if (!company || !answers) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={5} label={messages.common.loading} />;

  const { name, since, about, address } = answers;
  const nameOk = isCompany(name);
  const sinceOk = isSinceYear(Number(since));
  const aboutOk = isCompanyAbout(about);
  const addressOk = isOfficeAddress(address);
  const change = (next: Partial<Answers>) => {
    setError(false);
    setAnswers({ ...answers, ...next });
  };
  const leave = (field: keyof Answers) => () => setLeft({ ...left, [field]: true });
  const missing = [!nameOk && t.name, !sinceOk && messages.site.builders.sinceName, !aboutOk && t.about, !addressOk && t.address].filter(Boolean).join(', ');
  const save = async () => {
    setSaving(true);
    const res = await api('/builder/company', { method: 'POST', body: { name, since: Number(since), about: about.trim() || null, address: cleanText(address) || null } });
    if (res.ok) await load();
    setSaving(false);
    setError(!res.ok);
    if (res.ok) toast(t.saved);
  };
  const again = () => load(true);

  return (
    <div className={styles.page}>
      <section className={`${property.card} ${styles.look}`} aria-label={t.look}>
        <CompanyHead
          level={2}
          role={developer ? 'DEVELOPER' : 'BUILDER'}
          name={cleanText(name)}
          blank={t.noName}
          city={company.city}
          logo={company.logo}
          banner={company.banner}
          verified={company.rera.verified !== null}
          onBanner={<OnePicture className={styles.bannerDo} path="/builder/company/pictures/banner" picture={company.banner} words={t.banner} onChange={again} />}
          onLogo={<OnePicture className={styles.logoDo} path="/builder/company/pictures/logo" picture={company.logo} words={t.logo} onChange={again} />}
        />
        <div className={company.publicId ? styles.open : styles.shut}>
          <p>{company.publicId ? t.open : t.shut}</p>
          {company.publicId ? (
            <Link href={`/builders/${company.publicId}`} prefetch={false}>
              {t.openSee}
              <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
            </Link>
          ) : null}
        </div>
        {company.banner ? null : <p className={styles.hint}>{t.bannerHint}</p>}
      </section>

      {/* Not a <form>: the RERA card opens a question with a form of its own, and a form never stands in a form. */}
      <div className={styles.form}>
        <Ask title={t.name} star>
          <TextField label={t.name} className={property.bare} value={name} maxLength={LIMITS.company} autoComplete="organization" onChange={(e) => change({ name: e.target.value })} onBlur={leave('name')} error={left.name && !nameOk ? t.nameHint : undefined} />
        </Ask>
        <Ask title={t.since} star>
          <TextField label={t.since} className={property.bare} value={since} inputMode="numeric" maxLength={4} autoComplete="off" placeholder="2010" onChange={(e) => change({ since: e.target.value.replace(/\D/g, '') })} onBlur={leave('since')} error={left.since && !sinceOk ? fill(t.sinceHint, { y: new Date().getFullYear() }) : undefined} />
        </Ask>
        <div className={styles.wide}>
          <Ask title={t.about} side={<span className={styles.count}>{`${about.length} / ${LIMITS.companyAbout}`}</span>}>
            <div className={property.bare}>
              <TextArea label={t.about} rows={4} value={about} maxLength={LIMITS.companyAbout} onChange={(e) => change({ about: e.target.value })} onBlur={leave('about')} help={developer ? messages.developerHome.aboutHelp : t.aboutHelp} error={left.about && !aboutOk ? t.aboutHint : undefined} />
            </div>
          </Ask>
        </div>
        <Ask title={t.address}>
          <TextField
            label={t.address}
            className={property.bare}
            value={address}
            maxLength={LIMITS.address}
            autoComplete="off"
            onChange={(e) => change({ address: e.target.value })}
            onBlur={leave('address')}
            help={common.optional}
            error={left.address && !addressOk ? common.addressHint : undefined}
          />
          <p className={styles.city}>
            {t.cityNote} <Link href="/app/account">{t.cityChange}</Link>
          </p>
        </Ask>
        <Ask title={t.rera} region>
          <ReraRow rera={company.rera} onChanged={again} />
          <p className={property.hint}>{t.reraSub}</p>
        </Ask>
        <section className={`${property.card} ${property.foot} ${styles.wide}`}>
          {error ? (
            <OneLine className={property.wrongLine} role="alert">
              {common.fail}
            </OneLine>
          ) : missing ? (
            <OneLine className={property.leftLine} role="status">
              {fill(common.missing, { x: missing })}
            </OneLine>
          ) : (
            <p className={property.hint}>{common.note}</p>
          )}
          <Button type="button" fullWidth onClick={() => void save()} disabled={!!missing || !changed || saving} aria-busy={saving}>
            {t.save}
          </Button>
        </section>
      </div>
    </div>
  );
}
