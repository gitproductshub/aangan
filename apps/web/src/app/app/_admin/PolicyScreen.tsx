'use client';

import Link from 'next/link';
import { useState } from 'react';
import { LIMITS, POLICY_DOCS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { ListFooter } from '../../../components/ListFooter';
import { LoadFailed } from '../../../components/LoadFailed';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { policyVersionText } from '../../../lib/policy';
import settings from '../Settings.module.css';
import admin from './Admin.module.css';
import styles from './Policy.module.css';
import { docTitle, hasUntranslated, headingOf, isChanged, needs, type PolicyDraft, type PolicyVersionRow, sectionBlanks } from './policy-types';
import { ReasonDialog } from './ReasonDialog';
import { SectionDialog } from './SectionDialog';
import { TranslateAgain } from './TranslateAgain';
import { FIRST, type Place, useList } from './useList';
import { useDoc, usePolicyEditor } from './usePolicyEditor';

/**
 * Super Admin > Settings > Edit Terms & Privacy (owner, 23/12/2026; Phase 2.2a): the sections as one list, a tap opens a
 * section to write it. Everything goes into the draft; members see it only after Preview > Publish.
 */
export function PolicyScreen() {
  const { messages, locale } = usePreferences();
  const t = messages.policyEdit;
  const toast = useToast();
  const { view, failed, load, texts, changed, setDraft } = usePolicyEditor();
  const [doc, setDoc] = useDoc();
  /** The open section; its number after the last one = a new section. */
  const [open, setOpen] = useState<number | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const [discarding, setDiscarding] = useState(false);

  const back = (
    <Link href="/app/settings" className={admin.back}>
      <Icon path={ICON.chevronLeft} size={18} />
      {messages.panel.title.settings}
    </Link>
  );
  if (!view || !texts) {
    return (
      <div className={admin.page}>
        {back}
        {failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={5} label={messages.common.loading} />}
      </div>
    );
  }

  const { live } = view;
  const rev = view.draft?.rev ?? 0;
  const list = texts[doc];
  const saved = (text: string) => (draft: PolicyDraft) => {
    setDraft(draft);
    setOpen(null);
    setRemoving(null);
    toast(hasUntranslated(draft.texts) ? t.savedOnly : text);
  };

  return (
    <div className={admin.page}>
      {back}
      <div className={styles.columns}>
        <section className={`${settings.card} ${styles.status}`} aria-label={fill(t.live, { n: live.number })}>
          <div className={styles.statusHead}>
            <h2 className={admin.headName}>{fill(t.live, { n: live.number })}</h2>
            {changed ? <Badge tone="warn">{t.draft}</Badge> : null}
          </div>
          <p className={styles.since}>{fill(t.since, { d: dateText(`${live.publishedOn}T12:00:00`) })}</p>
          <p className={styles.how}>{changed ? fill(t.draftSub, { n: live.number }) : t.how}</p>
          {view.draft && hasUntranslated(view.draft.texts) ? <TranslateAgain rev={rev} onDone={setDraft} /> : null}
          {changed ? (
            <div className={styles.buttons}>
              <Link href="/app/settings/policy/preview" className={styles.primary}>
                {t.preview}
              </Link>
              <button type="button" className={settings.logout} onClick={() => setDiscarding(true)}>
                {t.discard}
              </button>
            </div>
          ) : null}
        </section>

        <div className={styles.main}>
          <OptionGroup label={t.which} value={doc} onChange={setDoc} options={POLICY_DOCS.map((d) => ({ value: d, label: docTitle(messages, d) }))} />
          <ol className={styles.list}>
            {list.map((section, i) => {
              const n = section.en.points.length;
              const need = needs(section);
              return (
                <li key={i}>
                  <button type="button" className={styles.row} onClick={() => setOpen(i)}>
                    <span className={styles.number}>{i + 1}</span>
                    <span className={styles.rowText}>
                      <span className={styles.rowTitle}>{headingOf(section, locale)}</span>
                      <span className={admin.rowSub}>{n === 1 ? t.point : fill(t.points, { n })}</span>
                      <span className={styles.tags}>
                        {isChanged(section, live.texts[doc]) ? <Badge tone="info">{t.changed}</Badge> : null}
                        {need === 'english' ? <Badge tone="bad">{t.empty}</Badge> : null}
                        {need === 'translation' ? <Badge tone="warn">{t.untranslated}</Badge> : null}
                        {need === 'rest' ? <Badge tone="warn">{t.rest}</Badge> : null}
                        {sectionBlanks(section).length > 0 ? <Badge tone="warn">{t.blank}</Badge> : null}
                      </span>
                    </span>
                    <Icon path={ICON.chevronRight} size={16} className={styles.chevron} />
                  </button>
                </li>
              );
            })}
          </ol>
          <Button variant="outline" fullWidth disabled={list.length >= LIMITS.policySections} onClick={() => setOpen(list.length)}>
            {t.add}
          </Button>
        </div>
      </div>
      <Versions liveNumber={live.number} />

      {open !== null ? (
        <SectionDialog
          key={`${doc}${open}`}
          doc={doc}
          index={open}
          count={list.length}
          section={list[open] ?? null}
          rev={rev}
          onClose={() => setOpen(null)}
          onRemove={() => {
            setRemoving(open);
            setOpen(null);
          }}
          onSaved={saved(t.saved)}
        />
      ) : null}
      {removing !== null && list[removing] ? (
        <ReasonDialog<PolicyDraft>
          title={fill(t.removeTitle, { h: headingOf(list[removing], locale) })}
          sub={t.removeSub}
          button={t.remove}
          danger
          noReason
          send={() => api('/admin/policy/draft', { method: 'POST', body: { rev, doc, change: 'remove', index: removing } })}
          onClose={() => setRemoving(null)}
          onDone={saved(t.removed)}
        />
      ) : null}
      {discarding ? (
        <ReasonDialog
          title={t.discardTitle}
          sub={t.discardSub}
          button={t.discard}
          danger
          noReason
          send={() => api('/admin/policy/draft/discard', { method: 'POST', body: {} })}
          onClose={() => setDiscarding(false)}
          onDone={() => {
            setDiscarding(false);
            setDraft(null);
            toast(t.discarded);
          }}
        />
      ) : null}
    </div>
  );
}

/** Every published version (append-only): a tap opens the text exactly as members agreed to it. */
function Versions({ liveNumber }: { liveNumber: number }) {
  const { messages } = usePreferences();
  const t = messages.policyEdit;
  const [place, setPlace] = useState<Place>(FIRST);
  const { items, failed, load, pager } = useList<PolicyVersionRow>('/admin/policy/versions', place, setPlace);
  return (
    <section className={settings.card} aria-label={t.versions}>
      <p className={settings.heading}>{t.versions}</p>
      <p className={settings.sub}>{t.versionsSub}</p>
      {items ? (
        <div className={admin.stack}>
          <div className={settings.rows}>
            {items.map((v) => (
              <Link key={v.id} href={`/app/settings/policy/${v.id}`} prefetch={false} className={`${settings.row} ${settings.link}`}>
                <span className={styles.rowText}>
                  {policyVersionText(messages, v)}
                  {v.publishedBy ? <span className={admin.rowSub}>{v.publishedBy}</span> : null}
                </span>
                {v.number === liveNumber ? <Badge tone="ok">{t.liveTag}</Badge> : null}
                <Icon path={ICON.chevronRight} size={16} />
              </Link>
            ))}
          </div>
          <ListFooter {...pager} />
        </div>
      ) : failed ? (
        <LoadFailed onRetry={() => void load()} />
      ) : (
        <SkeletonList rows={1} label={messages.common.loading} />
      )}
    </section>
  );
}
