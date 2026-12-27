'use client';

import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { WHATSAPP } from '../_enquiry/ContactLinks';
import styles from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';

const LINK = 'M9 15l6-6M11 6l.5-.5a5 5 0 0 1 7 7l-.5.5M13 18l-.5.5a5 5 0 0 1-7-7l.5-.5';

/** "Project advertisement / promotion" (P2; Phase 6.8): the open page of a project to anybody. A paid place comes with the plans (Part 11). */
export function Promote({ id, name }: { id: string; name: string }) {
  const { projects, help } = useMessages();
  const t = projects.promote;
  const toast = useToast();
  const link = `${window.location.origin}/projects/${id}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast(help.friends.copied);
    } catch {
      toast(help.wrong.FAIL);
    }
  };
  return (
    <section className={`${styles.card} ${styles.part}`} aria-label={t.title}>
      <h3 className={styles.partTitle}>{t.title}</h3>
      <p className={styles.nowText}>{t.sub}</p>
      <div className={styles.acts}>
        <a className={`${styles.act} ${styles.first}`} href={`https://wa.me/?text=${encodeURIComponent(fill(t.message, { n: name, l: link }))}`} target="_blank" rel="noopener noreferrer">
          <Icon path={WHATSAPP} size={19} strokeWidth={1.8} />
          {help.friends.whatsapp}
        </a>
        <Act icon={LINK} text={t.copy} onClick={() => void copy()} />
      </div>
      <p className={styles.nowText}>{t.later}</p>
    </section>
  );
}
