'use client';

import { useState } from 'react';
import { POLICY_DOCS, POLICY_LOCALES, type PolicyDoc, type PolicyLocale, type PolicySection, type PolicyTexts } from '@aangan/validation';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { LOCALE_NAMES } from '../../../i18n/config';
import { policyVersionText } from '../../../lib/policy';
import { PolicyArticle } from '../../legal/PolicyArticle';
import styles from './Policy.module.css';
import { docTitle, type PolicyVersion } from './policy-types';
import { useDoc } from './usePolicyEditor';

/** Both texts as members read them, to look through in all three languages. */
export function PolicyReader({ version, texts, mark }: { version: PolicyVersion; texts: PolicyTexts; mark?: (section: PolicySection, doc: PolicyDoc) => string | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.policyEdit;
  const [doc, setDoc] = useDoc();
  const [language, setLanguage] = useState<PolicyLocale>(locale);
  const list = texts[doc];
  return (
    <div className={styles.main}>
      <OptionGroup label={t.which} value={doc} onChange={setDoc} options={POLICY_DOCS.map((d) => ({ value: d, label: docTitle(messages, d) }))} />
      <OptionGroup label={t.language} value={language} onChange={setLanguage} options={POLICY_LOCALES.map((l) => ({ value: l, label: LOCALE_NAMES[l].label }))} />
      <PolicyArticle
        level="h2"
        lang={language}
        title={docTitle(messages, doc)}
        version={policyVersionText(messages, version)}
        sections={list.map((s) => s[language])}
        mark={mark ? (i) => (list[i] ? mark(list[i], doc) : null) : undefined}
      />
    </div>
  );
}
