'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { Badge } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SkeletonList } from '../../../components/Skeleton';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { useRefresh } from '../_admin/useRefresh';
import { WHATSAPP } from '../_enquiry/ContactLinks';
import find from '../_find/Find.module.css';
import help from '../_help/Help.module.css';
import { Steps } from '../_help/Steps';
import { AskCard } from '../_property/AskCard';
import property from '../_property/Property.module.css';
import styles from './Agreement.module.css';
import { agreementWrong } from './agreement-types';
import { useKindOff } from './KindOff';

/** Answer of GET /helping (apps/api/src/agreements/helping.service.ts). */
interface HelpAsked {
  id: string;
  code: string;
  state: 'OPEN' | 'WRITING' | 'SENT';
  helper: string | null;
  until: string;
  agreementId: string | null;
}

/** "Mere liye listing daalo" (P5 Extra): a link for somebody who writes the property, and how far each one is. */
export function AddForMe() {
  const { messages } = usePreferences();
  const t = messages.agreement.help;
  const toast = useToast();
  const off = useKindOff('FOR_OWNER');
  const [links, setLinks] = useState<HelpAsked[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await api<HelpAsked[]>('/helping');
    setFailed(!res.ok);
    if (res.ok) setLinks(res.data);
  }, []);
  useRefresh(load);
  if (!links) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={3} label={messages.common.loading} />;
  const make = async () => {
    setBusy(true);
    const res = await api('/helping', { method: 'POST', body: {} });
    await load();
    setBusy(false);
    if (!res.ok) toast(agreementWrong(res.error.code, messages.agreement.wrong));
  };
  const linkOf = (l: HelpAsked) => `${window.location.origin}/app/add-for/${l.code}`;
  const copy = async (l: HelpAsked) => {
    try {
      await navigator.clipboard.writeText(linkOf(l));
      toast(t.copied);
    } catch {
      toast(messages.agreement.wrong.FAIL);
    }
  };
  return (
    <div className={help.two}>
      <div className={help.column}>
        <section className={`${property.card} ${property.part}`}>
          <h2 className={help.big}>{t.title}</h2>
          <p className={property.nowText}>{off ? messages.agreement.offNow[0] : t.sub}</p>
          <Button fullWidth className={help.print} variant={links.length > 0 ? 'secondary' : 'primary'} disabled={busy || off} aria-busy={busy} onClick={() => void make()}>
            {t.make}
          </Button>
        </section>
        {links.length > 0 ? (
          <section className={`${property.card} ${property.part}`}>
            <h3 className={property.partTitle}>{t.open}</h3>
            <ul className={styles.links}>
              {links.map((l) => (
                <li key={l.id}>
                  <div className={styles.linkTop}>
                    <Badge tone={l.state === 'SENT' ? 'warn' : l.state === 'WRITING' ? 'info' : 'off'}>{fill(t.state[l.state], { n: l.helper ?? '' })}</Badge>
                    {l.state === 'OPEN' ? fill(t.till, { d: dateText(l.until) }) : l.state === 'SENT' ? l.helper : null}
                  </div>
                  {l.state === 'OPEN' ? <p className={help.link}>{linkOf(l)}</p> : null}
                  <div className={styles.linkActs}>
                    {l.state === 'OPEN' ? (
                      <>
                        <a className={find.goFind} href={`https://wa.me/?text=${encodeURIComponent(fill(t.message, { l: linkOf(l) }))}`} target="_blank" rel="noopener noreferrer">
                          <Icon path={WHATSAPP} size={19} strokeWidth={1.8} />
                          {t.whatsapp}
                        </a>
                        <Button variant="outline" onClick={() => void copy(l)}>
                          {t.copy}
                        </Button>
                      </>
                    ) : null}
                    {l.state === 'SENT' ? (
                      <Link className={find.goFind} href={`/app/agreements/${l.agreementId}`}>
                        {t.read}
                      </Link>
                    ) : (
                      <button type="button" className={`${property.act} ${property.red}`} onClick={() => setStopping(l.id)}>
                        {t.stop}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      <div className={help.column}>
        <Steps title={t.how} list={t.steps} />
      </div>
      {stopping ? (
        <AskCard
          danger
          {...t.stopAsk}
          button={t.stop}
          yes={async () => {
            const res = await api(`/helping/${stopping}/stop`, { method: 'POST', body: {} });
            void load();
            if (!res.ok) return agreementWrong(res.error.code, messages.agreement.wrong);
            toast(t.stopped);
            setStopping(null);
            return null;
          }}
          onClose={() => setStopping(null)}
        />
      ) : null}
    </div>
  );
}
