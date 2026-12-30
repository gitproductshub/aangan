'use client';

import { longestText, textHoles, textProblem } from '@aangan/validation';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill, type Locale, LOCALES } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { PEN } from '../../../lib/page-icons';
import { WordsDialog } from '../_content/WordsDialog';
import styles from './OwnTexts.module.css';
import type { OwnLine, OwnText } from './own-texts';

const three = (of: OwnText['was']) => ({ en: of.en ?? '', hi: of.hi ?? '', gu: of.gu ?? '' });

/** The words of one line in the three languages (Phase 10.11). What does not fit in its place cannot be saved; the server looks again. */
export function TextDialog({ area, title, line, onClose, onSaved }: { area: 'APP' | 'NEWS' | 'EMAIL'; title: string; line: OwnLine; onClose: () => void; onSaved: () => void }) {
  const { messages } = usePreferences();
  const { ownTexts: t } = messages;
  const toast = useToast();
  const places = line.texts[0]?.keys.length ?? 1;
  const holes = [...new Set(line.texts.flatMap((x) => textHoles(x.was.en ?? '')))];
  const wrong = (text: OwnText) => (next: string, l: Locale) => {
    const was = text.was[l] ?? '';
    const problem = textProblem(was, next);
    return problem === null ? null : problem === 'LONG' ? fill(t.long, { n: longestText(was) }) : problem === 'HOLES' ? (textHoles(was).length ? fill(t.keep, { h: textHoles(was).join(' ') }) : t.noHoles) : t.wrong[problem];
  };
  return (
    <WordsDialog
      title={title}
      icon={PEN}
      button={messages.staff.save}
      fields={line.texts.map((text, i) => ({
        label: line.texts.length > 1 ? (t.two[i] ?? '') : (line.label ?? t.words),
        most: 2000,
        // A short one (a button, a heading) in one line, a sentence in a field that grows.
        rows: LOCALES.some((l) => (text.was[l] ?? '').length > 34) ? 3 : undefined,
        start: three(text.now),
        ours: three(text.was),
        wrong: wrong(text),
        only: LOCALES.filter((l) => text.was[l] !== null),
      }))}
      top={
        holes.length || places > 1 ? (
          <div className={styles.notes}>
            {places > 1 ? <p>{fill(t.places, { n: places })}</p> : null}
            {holes.length ? <p>{fill(t.holes, { h: holes.join(' ') })}</p> : null}
          </div>
        ) : null
      }
      send={(texts) =>
        api('/admin/texts', {
          method: 'POST',
          // null = our own words again.
          body: { area, texts: line.texts.map(({ keys, was }, i) => ({ keys, ...Object.fromEntries(LOCALES.map((l) => [l, was[l] === null || texts[i]?.[l] === was[l] ? null : texts[i]?.[l]])) })) },
        })
      }
      onClose={onClose}
      onDone={() => {
        toast(messages.settings.saved);
        onSaved();
      }}
    />
  );
}
