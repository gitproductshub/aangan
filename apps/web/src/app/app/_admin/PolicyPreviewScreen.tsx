'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { POLICY_DOCS, policyReady } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { endUnfinished } from '../../../lib/unfinished';
import settings from '../Settings.module.css';
import admin from './Admin.module.css';
import { AskAgain } from './AskAgain';
import styles from './Policy.module.css';
import { docTitle, hasUntranslated, isChanged, type PolicyVersion, sectionBlanks, unfinished } from './policy-types';
import { PolicyReader } from './PolicyReader';
import { ReasonDialog } from './ReasonDialog';
import { TranslateAgain } from './TranslateAgain';
import { usePolicyEditor } from './usePolicyEditor';

/** The draft as members will read it, changed sections marked, and the only place with the Publish button. */
export function PolicyPreviewScreen() {
  const { messages } = usePreferences();
  const t = messages.policyEdit;
  const router = useRouter();
  const toast = useToast();
  const { view, failed, load, changed, setDraft } = usePolicyEditor();
  const [asking, setAsking] = useState(false);
  const [askAgain, setAskAgain] = useState(true);
  const [today] = useState(() => {
    const d = new Date();
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  });

  const page = (children: React.ReactNode) => (
    <div className={admin.page}>
      <Link href="/app/settings/policy" className={admin.back}>
        <Icon path={ICON.chevronLeft} size={18} />
        {t.title}
      </Link>
      {children}
    </div>
  );
  if (!view) return page(failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={5} label={messages.common.loading} />);
  if (!view.draft || !changed) return page(<EmptyState title={t.nothing} sub={t.nothingSub} />);

  const { live, draft } = view;
  const next = live.number + 1;
  const missing = unfinished(draft.texts);
  const blanks = POLICY_DOCS.some((d) => draft.texts[d].some((s) => sectionBlanks(s).length > 0));
  return page(
    <>
      <div className={styles.columns}>
        <section className={`${settings.card} ${styles.status}`} aria-label={fill(t.publish, { n: next })}>
          <h2 className={admin.headName}>{t.draft}</h2>
          <p className={styles.how}>{t.previewSub}</p>
          {missing.length > 0 ? (
            <>
              <p className={admin.flag}>{t.notReady}</p>
              <ul className={styles.missing}>
                {missing.map((x) => (
                  <li key={`${x.doc}${x.index}`}>
                    {`${docTitle(messages, x.doc)} · ${fill(t.section, { n: x.index + 1 })}: ${x.need === 'english' ? t.empty : t.rest}`}
                  </li>
                ))}
              </ul>
            </>
          ) : blanks && policyReady(draft.texts) ? (
            <p className={admin.flag}>{t.fillBlanks}</p>
          ) : null}
          {hasUntranslated(draft.texts) ? <TranslateAgain rev={draft.rev} onDone={setDraft} /> : null}
          <div className={styles.buttons}>
            <Button
              fullWidth
              disabled={!policyReady(draft.texts)}
              onClick={() => {
                // Always starts with the safe answer.
                setAskAgain(true);
                setAsking(true);
              }}
            >
              {fill(t.publish, { n: next })}
            </Button>
          </div>
        </section>
        <PolicyReader version={{ number: next, publishedOn: today }} texts={draft.texts} mark={(s, doc) => (isChanged(s, live.texts[doc]) ? t.changed : null)} />
      </div>
      {asking ? (
        <ReasonDialog<PolicyVersion>
          title={fill(t.publishTitle, { n: next })}
          sub={fill(t.publishSub, { o: live.number })}
          button={t.publishDo}
          noReason
          send={() => api('/admin/policy/publish', { method: 'POST', body: { rev: draft.rev, askAgain } })}
          onClose={() => {
            setAsking(false);
            void load();
          }}
          onDone={(now) => {
            toast(fill(t.published, { n: now.number }));
            void endUnfinished().then(() => router.replace('/app/settings/policy'));
          }}
        >
          <AskAgain value={askAgain} onChange={setAskAgain} />
        </ReasonDialog>
      ) : null}
    </>,
  );
}
