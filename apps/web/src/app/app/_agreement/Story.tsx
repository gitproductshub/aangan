import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { dateText, timeText } from '../../../lib/date';
import property from '../_property/Property.module.css';
import styles from './Agreement.module.css';
import type { AgreementAct, AgreementRecord } from './agreement-types';

/** Why Aangan ended it, or what somebody wrote. */
export const noteOf = (note: string, t: Messages['agreement']): string => (note in t.why ? t.why[note as keyof typeof t.why] : note);
export const whoDid = (e: AgreementAct, a: AgreementRecord, t: Messages['agreement'], me: string): string => (isBeforehand(e) ? (a.mine ? me : a.other) : e.mine === null ? t.aangan : e.mine ? me : a.other);
/** The yes of the broker who put it into the network, given to everybody on that day. */
const isBeforehand = (e: AgreementAct): boolean => e.what === 'ACCEPTED' && e.mine === null;

/** What happened, step by step: who, when, and that both boxes were ticked (V4-6). `me`: the name instead of "You", for Super Admin. */
export function Story({ agreement: a, me }: { agreement: AgreementRecord; me?: string }) {
  const { agreement: t, network } = usePreferences().messages;
  return (
    <section className={`${property.card} ${property.part}`}>
      <h3 className={property.partTitle}>{t.story}</h3>
      <ol className={styles.story}>
        {a.acts.map((e) => (
          <li key={`${e.at}${e.what}${e.no}`} data-tone={e.what === 'ACCEPTED' || e.what === 'DEAL_DONE' || e.what === 'FEE_PAID' ? 'good' : e.what === 'SENT' || e.what === 'COUNTER' ? undefined : 'over'}>
            <b>{t.acts[e.what]}</b>
            <span>
              {whoDid(e, a, t, me ?? t.you)}, {dateText(e.at)}, {timeText(e.at)}
            </span>
            {isBeforehand(e) && e.termsAt ? <span>{fill(network.beforehand, { d: dateText(e.termsAt) })}</span> : null}
            {e.termsAt && e.moneyAt ? <span>{fill(t.ticked, { a: timeText(e.termsAt), b: timeText(e.moneyAt) })}</span> : null}
            {e.note ? <q>{noteOf(e.note, t)}</q> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
