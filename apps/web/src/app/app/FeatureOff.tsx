'use client';

import Link from 'next/link';
import { type FeatureKey, type FeatureLook, featureOfPage } from '@aangan/validation';
import { usePathname } from 'next/navigation';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { fill } from '../../i18n/config';
import { usePreferences } from '../../components/PreferencesProvider';
import { CLOCK, LOCK } from '../../lib/page-icons';
import { Nothing } from './_admin/ControlTable';
import styles from './FeatureOff.module.css';
import { plansWith, useChoices, useMyPlan } from './_plan/PlanNow';
import { ContactActions } from './ContactActions';
import { useMember } from './member-context';
import { HelpLink, StateFrame } from './StateScreen';

/** Instead of a page that Super Admin switched off (Phase 10.5) or that his plan does not have (Phase 11.2): "Coming soon", a lock with the plans, or simply not here. */
export function FeatureOff({ look }: { look: FeatureLook }) {
  const t = usePreferences().messages.featureOff;
  const key = featureOfPage(usePathname() ?? '');
  if (look === 'LOCK') return <Locked feature={key} />;
  const soon = look === 'SOON';
  return <OffCard icon={soon ? CLOCK : LOCK} title={soon ? t.soonTitle : t.goneTitle} sub={soon ? t.soonSub : t.goneSub} />;
}

/** The lock says in which plans it is. In a team only the owner of the company chooses the plan. */
function Locked({ feature }: { feature: FeatureKey | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.featureOff;
  const { team } = useMember();
  const plan = useMyPlan();
  const choices = useChoices();
  const missing = feature !== null && plan?.features != null && !plan.features.includes(feature);
  const names = missing ? plansWith(choices, feature, locale) : '';
  const sub = team ? (missing ? t.planTeam : t.lockSubPlain) : missing ? (names ? fill(t.planIn, { p: names }) : t.planNone) : t.lockSub;
  return <OffCard icon={LOCK} title={missing ? t.planTitle : t.lockTitle} sub={sub} plans={!team} />;
}

function OffCard({ icon, title, sub, plans }: { icon: string; title: string; sub: string; plans?: boolean }) {
  const t = usePreferences().messages.featureOff;
  return (
    <section className={styles.card}>
      <Nothing
        icon={icon}
        title={title}
        sub={sub}
        action={
          <Link href={plans ? '/app/plan' : '/app'}>
            <Button variant="primary" size="md" tabIndex={-1}>
              {plans ? t.upgrade : t.home}
            </Button>
          </Link>
        }
      />
    </section>
  );
}

/** At a line of the menu whose page is switched off: "Soon", or a small lock. */
export function OffPill({ look }: { look: FeatureLook }) {
  const t = usePreferences().messages.featureOff;
  return look === 'SOON' ? (
    <span className={styles.pill}>{t.soonPill}</span>
  ) : (
    <span className={styles.pill} role="img" aria-label={t.locked}>
      <Icon path={LOCK} size={13} />
    </span>
  );
}

/** The whole panel of this role is closed: help and his tickets stay open. */
export function PanelOff({ look }: { look: FeatureLook }) {
  const t = usePreferences().messages.featureOff;
  const soon = look === 'SOON';
  return (
    <StateFrame icon={soon ? CLOCK : LOCK} title={soon ? t.panelSoon : t.panelLock} sub={soon ? t.panelSoonSub : t.panelLockSub}>
      <ContactActions />
      <HelpLink />
    </StateFrame>
  );
}
