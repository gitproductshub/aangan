'use client';

import { type CSSProperties, useState } from 'react';
import { BRAND_COLOR, brandColors, SOCIALS } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { HOUSE_ICON, SOCIAL_ICON } from '../../../lib/brand';
import { SEARCH } from '../../../lib/page-icons';
import settings from '../Settings.module.css';
import { type BrandView, type StandardWords, wordsOf } from './brand-draft';
import styles from './Branding.module.css';

/** What everybody will see, before anybody sees it (P1 "Preview aur Publish button"): the website, the app, an email and Google, in Light and Dark. */
export function BrandPreview({ view: { brand, pictures }, standard }: { view: BrandView; standard: StandardWords }) {
  const { messages, locale, shownTheme } = usePreferences();
  const t = messages.branding;
  const [theme, setTheme] = useState(shownTheme);
  const words = (part: Parameters<typeof wordsOf>[1]) => wordsOf(brand, part, standard, locale);
  const [name, tagline] = [words('name') ?? '', words('tagline')];
  const colors = brandColors(brand.color ?? BRAND_COLOR)[theme];
  const vars = Object.fromEntries(Object.entries(colors).map(([key, value]) => [`--${key}`, value])) as CSSProperties;
  const picture = theme === 'dark' && pictures.logoDark ? pictures.logoDark : pictures.logo;
  const head = picture ? (
    <img src={picture} alt={name} className={theme === 'dark' && !pictures.logoDark ? styles.plate : undefined} />
  ) : (
    <>
      <span className={styles.house}>
        <Icon path={HOUSE_ICON} size={18} />
      </span>
      {name}
    </>
  );
  const icon = pictures.icon ? (
    <img src={pictures.icon} alt="" />
  ) : (
    <span className={styles.house}>
      <Icon path={HOUSE_ICON} size={30} />
    </span>
  );
  return (
    <section className={`${settings.card} ${styles.preview}`} aria-label={t.preview}>
      <div className={styles.previewHead}>
        <p className={settings.heading}>{t.preview}</p>
        <OptionGroup look="compact" label={t.preview} value={theme} onChange={setTheme} options={[{ value: 'light', label: messages.common.light }, { value: 'dark', label: messages.common.dark }]} />
      </div>
      <div className={styles.world} data-theme={theme} style={vars}>
        <figure className={styles.site}>
          <figcaption>{t.website}</figcaption>
          <div className={styles.screen}>
            <p className={styles.name}>{head}</p>
            <div className={styles.hero}>
              <b>{t.sampleTitle}</b>
              <span>
                <Icon path={SEARCH} size={15} strokeWidth={2.2} />
                {t.sampleButton}
              </span>
            </div>
            <div className={styles.end}>
              {tagline ? <b>{tagline}</b> : null}
              <span>{words('footer')}</span>
              {brand.email ? <span className={styles.mail}>{brand.email}</span> : null}
              {SOCIALS.some((kind) => brand.social[kind]) ? (
                <span className={styles.social}>
                  {SOCIALS.filter((kind) => brand.social[kind]).map((kind) => (
                    <Icon key={kind} path={SOCIAL_ICON[kind]} size={17} strokeWidth={1.8} />
                  ))}
                </span>
              ) : null}
            </div>
          </div>
        </figure>
        <figure>
          <figcaption>{t.app}</figcaption>
          <div className={`${styles.screen} ${styles.app}`}>
            <span className={styles.appIcon}>{icon}</span>
            <small>{name}</small>
          </div>
        </figure>
        <figure data-theme="light" className={styles.letter} style={{ '--band': brandColors(brand.color ?? BRAND_COLOR).light.primary } as CSSProperties}>
          <figcaption>{t.mail}</figcaption>
          <div className={styles.screen}>
            <p>{name}</p>
            <span>123456</span>
            {tagline || brand.email ? <small>{[tagline, brand.email].filter(Boolean).join(' · ')}</small> : null}
          </div>
        </figure>
        <figure data-theme="light" className={styles.google}>
          <figcaption>{t.google}</figcaption>
          <div className={styles.screen}>
            <p>
              <span className={styles.tabIcon}>{pictures.favicon || pictures.icon ? <img src={pictures.favicon ?? pictures.icon ?? ''} alt="" /> : <Icon path={HOUSE_ICON} size={13} />}</span>
              {name}
            </p>
            <b>{words('title')}</b>
            <span>{words('about')}</span>
          </div>
        </figure>
      </div>
    </section>
  );
}
