import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { dateText, timeText } from '../../../lib/date';
import help from '../_help/Help.module.css';
import { type AgreementRecord, aboutOf, companyWord, ofBrokers, termRows, unitsOf } from './agreement-types';
import { noteOf, whoDid } from './Story';

/** The record on paper (V4-4 "both have a copy as PDF"): always black on white. */
export function AgreementSheet({ agreement: a, helper }: { agreement: AgreementRecord; helper?: string }) {
  const { messages, locale } = usePreferences();
  const t = messages.agreement;
  const at = (iso: string) => `${dateText(iso)}, ${timeText(iso)}`;
  const [from, to] = a.mine ? [a.me, a.other] : [a.other, a.me];
  const { records } = messages;
  const about = aboutOf(a, messages, locale);
  const [first, second] = a.kind === 'WORK' ? [companyWord(a, t), t.work.vendor] : a.kind === 'PROJECT' ? [companyWord(a, t), t.broker] : a.kind === 'NEED' ? [t.need.gave, t.need.got] : ofBrokers(a.kind) ? [records.gave, records.got] : a.kind === 'OWNER_BROKER' ? [t.owner, t.broker] : [helper ?? t.helper, t.owner];
  const rows: [string, string][] = [
    [t.states[a.state], a.state === 'ACTIVE' && a.validUntil ? fill(t.runsTo, { d: dateText(a.validUntil) }) : at(a.endedAt ?? a.acceptedAt ?? a.at)],
    [first, from],
    [second, to],
    [a.property.project ? t.share.glimpse : a.kind === 'NEED' ? t.need.glimpse : t.glimpse, [about.what, about.price].filter(Boolean).join(', ')],
    ...(a.kind === 'PROJECT' && a.property.project ? [[t.share.which, unitsOf(a.property.project.units, t, a.property.project.kinds)] as [string, string]] : []),
  ];
  return (
    <article className={help.paper}>
      <h1>
        {t.aangan}: {fill(t.number, { n: a.number })}
      </h1>
      <Rows rows={rows} />
      {a.versions.map((v) =>
        v.terms ? (
          <section key={v.no}>
            <h2>
              {v.no === a.agreedNo ? t.termsNow : t.terms} {v.no} ({at(v.at)})
            </h2>
            <Rows rows={termRows(v.terms, a.kind, t)} />
          </section>
        ) : null,
      )}
      <h2>{t.lineTitle}</h2>
      <p>{a.line[locale]}</p>
      <h2>{t.story}</h2>
      <Rows rows={a.acts.map((e) => [t.acts[e.what], [whoDid(e, a, t, a.me), at(e.at), e.termsAt && e.moneyAt ? fill(t.ticked, { a: timeText(e.termsAt), b: timeText(e.moneyAt) }) : null, e.note && noteOf(e.note, t)].filter(Boolean).join(', ')])} />
    </article>
  );
}
function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl>
      {rows.map(([label, value], i) => (
        <div key={`${label}${i}`}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
