'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import type { Brand } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { HOUSE_ICON } from '../../../lib/brand';
import { GLOBE, LETTER, NOTE, PEN, PICTURES, SEARCH, STAR, TAG, TALK } from '../../../lib/page-icons';
import { useUnfinished } from '../../../lib/unfinished';
import settings from '../Settings.module.css';
import { BrandDialog, PartMark } from './BrandDialogs';
import { type BrandPart, type BrandView, changedParts, linesTo, NO_BRAND, partText, PARTS, type StandardWords, waitingText } from './brand-draft';
import styles from './Branding.module.css';
import { BrandPreview } from './BrandPreview';
import { BrandVersions } from './BrandVersions';
import own from './OwnTexts.module.css';
import { ReasonDialog } from './ReasonDialog';
import { ResetToDefault } from './ResetToDefault';
import { useRefresh } from './useRefresh';

const ICONS: Record<BrandPart, string> = { name: HOUSE_ICON, tagline: TALK, footer: NOTE, email: LETTER, logo: PICTURES, logoDark: PICTURES, icon: PICTURES, favicon: PICTURES, color: STAR, title: SEARCH, about: TAG, social: GLOBE };

/**
 * Aangan control > Branding (P1 "Branding: naam, tagline, logo, favicon, app icon, colors, footer, support email, social links, SEO ... Preview aur
 * Publish button, rollback"; Phase 10.12). A line opens its own small card; what is chosen there stands only in the preview until he publishes.
 */
export function BrandingScreen({ standard }: { standard: StandardWords }) {
  const { messages, locale } = usePreferences();
  const t = messages.branding;
  const toast = useToast();
  const router = useRouter();
  const [live, setLive] = useState<BrandView | null>(null);
  const [failed, setFailed] = useState(false);
  const [next, setNext] = useState<BrandView | null>(null);
  const [open, setOpen] = useState<BrandPart | null>(null);
  const [asking, setAsking] = useState<'publish' | 'away' | null>(null);
  const [round, setRound] = useState(0);
  const load = useCallback(async () => {
    const res = await api<BrandView>('/admin/brand');
    setFailed(!res.ok);
    if (res.ok) setLive(res.data);
  }, []);
  useRefresh(load);
  const waiting = live && next ? changedParts(next.brand, live.brand) : [];
  useUnfinished(waiting.length > 0, 'page');
  if (!live) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={6} label={messages.common.loading} />;

  const view = next ?? live;
  const publish = (brand: Brand, reason: string) => api('/admin/brand', { method: 'POST', body: { brand, reason } });
  const done = () => {
    setAsking(null);
    setNext(null);
    setRound((n) => n + 1);
    toast(t.published);
    void load();
    // The website looks for a new one every 15 seconds; after that this page has it too.
    setTimeout(() => router.refresh(), 16_000);
  };
  const line = (part: BrandPart) => (
    <li key={part}>
      <button type="button" className={own.line} onClick={() => setOpen(part)}>
        <span className={styles.mark} data-theme={part === 'logoDark' && view.brand.logoDark ? 'dark' : part === 'logo' && view.brand.logo ? 'light' : undefined} aria-hidden="true">
          <PartMark part={part} view={view} icon={ICONS[part]} />
        </span>
        <span className={own.said}>
          <small>{t.parts[part]}</small>
          <span className={styles.value}>{partText(messages, view.brand, part, standard, locale)}</span>
          {waiting.includes(part) ? <span className={`${own.changed} ${styles.new}`}>{t.changed}</span> : null}
        </span>
        <span className={own.pen} aria-hidden="true">
          <Icon path={PEN} size={16} strokeWidth={2} />
        </span>
      </button>
    </li>
  );
  return (
    <div className={own.page}>
      <p className={own.how}>{t.how}</p>
      <div className={styles.grid}>
        <div className={styles.side}>
          {(Object.keys(PARTS) as (keyof typeof PARTS)[]).map((group) => (
            <section key={group} className={`${settings.card} ${own.lines} ${styles.lines}`} aria-label={t.groups[group]}>
              <p className={settings.heading}>{t.groups[group]}</p>
              <ul>{PARTS[group].map(line)}</ul>
            </section>
          ))}
        </div>
        <div className={styles.side}>
          <BrandPreview view={view} standard={standard} />
          <section className={`${settings.card} ${styles.publish}`} aria-label={t.publish}>
            <p className={settings.heading}>{waiting.length ? waitingText(messages, waiting.length) : t.nothingNew}</p>
            <p className={settings.sub}>{waiting.length ? t.waitingSub : t.nothingNewSub}</p>
            <div className={styles.buttons}>
              {waiting.length ? (
                <Button variant="outline" onClick={() => setAsking('away')}>
                  {t.throwAway}
                </Button>
              ) : null}
              <Button disabled={!waiting.length} onClick={() => setAsking('publish')}>
                {t.publish}
              </Button>
            </div>
            <ResetToDefault sub={t.resetSub} lines={linesTo(messages, live.brand, NO_BRAND.brand, standard, locale)} send={(reason) => publish(NO_BRAND.brand, reason)} onDone={done} />
          </section>
        </div>
      </div>
      <BrandVersions round={round} onBack={done} />
      {open ? (
        <BrandDialog
          part={open}
          draft={view}
          standard={standard}
          onClose={() => setOpen(null)}
          onTake={(change, pictures) => {
            setNext({ brand: { ...view.brand, ...change }, pictures: { ...view.pictures, ...pictures } });
            setOpen(null);
          }}
        />
      ) : null}
      {asking === 'publish' ? <ReasonDialog title={t.ask} sub={`${waiting.map((part) => t.parts[part]).join(', ')}. ${t.askSub}`} button={t.publish} send={(reason) => publish(view.brand, reason)} onClose={() => setAsking(null)} onDone={done} /> : null}
      {asking === 'away' ? (
        <ReasonDialog
          title={t.throwAsk[0] ?? ''}
          sub={t.throwAsk[1] ?? ''}
          button={t.throwAway}
          noReason
          send={async () => ({ ok: true, data: undefined })}
          onClose={() => setAsking(null)}
          onDone={() => {
            setAsking(null);
            setNext(null);
          }}
        />
      ) : null}
    </div>
  );
}
