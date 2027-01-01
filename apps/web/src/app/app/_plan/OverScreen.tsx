'use client';

import { PLAN_ROLES } from '@aangan/validation';
import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { FACE } from '../../../lib/page-icons';
import { ContactActions } from '../ContactActions';
import { useMember } from '../member-context';
import property from '../_property/Property.module.css';
import { LogoutButton, WideFrame } from '../StateScreen';
import { ASK } from '../_support/icon';
import { MyBills } from './MyBills';
import styles from './Over.module.css';
import { useMyPlan } from './PlanNow';
import { PayWaits, PlanShop, usePayNow } from './PlanShop';

const HOURGLASS = 'M6.5 7h11M6.5 17h11M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1zM6 4v2a6 6 0 1 0 12 0V4a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z';
const SIGNED = 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4';

/** Free days or plan over (V5-22): the login works and opens the plans at once. His work is kept; agreements, his own data and help never cost anything. */
export function OverScreen() {
  const t = usePreferences().messages.panel;
  const role = PLAN_ROLES.find((r) => r === useMember().role);
  const view = useMyPlan();
  const now = usePayNow();
  const open = [
    ['/app/agreements', SIGNED, t.openAgreements],
    ['/app/account', FACE, t.openAccount],
    ['/app/help', ASK, t.openHelp],
  ] as const;
  return (
    <WideFrame>
      <div className={styles.page}>
        <section className={styles.over}>
          <span className={styles.mark} aria-hidden="true">
            <Icon path={HOURGLASS} size={24} strokeWidth={1.9} />
          </span>
          <div>
            <h1>{view?.last ? t.planOver : t.expiredTitle}</h1>
            <p>{t.expiredSub}</p>
          </div>
        </section>
        <PayWaits now={now} view={view} />
        {role && view && now ? <PlanShop role={role} view={view} now={now} /> : <SkeletonList rows={3} label={t.plans} />}
        <MyBills />
        <div className={styles.end}>
          <section className={`${property.card} ${property.part}`}>
            <h2 className={property.partTitle}>{t.openNow}</h2>
            <ul className={styles.links}>
              {open.map(([href, icon, [name, sub]]) => (
                <li key={href}>
                  <Link href={href} prefetch={false}>
                    <span className={styles.icon} aria-hidden="true">
                      <Icon path={icon} size={20} strokeWidth={1.9} />
                    </span>
                    <span>
                      <b>{name}</b>
                      <small>{sub}</small>
                    </span>
                    <Icon path={ICON.chevronRight} size={16} strokeWidth={2.2} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <section className={`${property.card} ${property.part} ${styles.last}`}>
            <h2 className={property.partTitle}>{t.help}</h2>
            <ContactActions />
            <LogoutButton />
          </section>
        </div>
      </div>
    </WideFrame>
  );
}
