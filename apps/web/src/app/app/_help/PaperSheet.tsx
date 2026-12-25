import { useMessages } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { rupees } from '../../../lib/money';
import styles from './Help.module.css';
import { type PaperKind, type RentPaper, writeDate } from './papers';

/** Room to write by hand, where nothing was typed. */
const SHORT = '__________';
const LONG = '____________________';

/** The paper itself, always black on white: on the screen as a preview, and what is printed. */
export function PaperSheet({ kind, paper: p }: { kind: PaperKind; paper: RentPaper }) {
  const t = useMessages().help.papers;
  const text = (s: string) => s.trim() || LONG;
  const money = (n: number | null) => (n ? rupees(n) : `₹${SHORT}`);
  const count = (n: number | null) => (n ? String(n) : '____');
  const from = writeDate.isDay(p.from) ? p.from : SHORT;
  if (kind === 'agreement') {
    const answers = { p: text(p.place), u: p.use ? t.uses[p.use] : SHORT, f: from, m: count(p.months), t: writeDate.until(p.from, p.months) || SHORT, r: money(p.rent), d: count(p.payDay), s: money(p.deposit), k: count(p.notice) };
    return (
      <article className={styles.paper}>
        <p className={styles.draft}>{t.draft}</p>
        <h1>{t.agreementTitle}</h1>
        <p>{t.intro}</p>
        <p>{fill(t.ownerIs, { n: text(p.owner), a: text(p.ownerAddress) })}</p>
        <p>{fill(t.tenantIs, { n: text(p.tenant), a: text(p.tenantAddress) })}</p>
        <ol>
          {t.clauses.map((clause) => (
            <li key={clause}>{fill(clause, answers)}</li>
          ))}
        </ol>
        <div className={styles.signs}>
          {[t.signOwner, t.signTenant, fill(t.witness, { n: 1 }), fill(t.witness, { n: 2 }), t.placeDate].map((label) => (
            <p key={label}>{label}</p>
          ))}
        </div>
      </article>
    );
  }
  // Every line of the form has a line under it: an empty one is written on by hand.
  const phone = (n: string) => (n.length === 10 ? `+91 ${n}` : '');
  const rows: [string, [string, string][]][] = [
    [
      t.owner,
      [
        [t.name, p.owner.trim()],
        [t.phone, phone(p.ownerPhone)],
        [t.address, p.ownerAddress.trim()],
      ],
    ],
    [
      t.tenant,
      [
        [t.name, p.tenant.trim()],
        [t.father, p.father.trim()],
        [t.phone, phone(p.tenantPhone)],
        [t.home, p.tenantAddress.trim()],
        [t.work, p.work.trim()],
        [`${t.idNumber} (${t.byHand})`, ''],
      ],
    ],
    [
      t.place,
      [
        [t.property, p.place.trim()],
        [t.since, writeDate.isDay(p.from) ? p.from : ''],
        [t.count, p.people ? String(p.people) : ''],
      ],
    ],
  ];
  return (
    <article className={styles.paper}>
      <h1>{t.policeTitle}</h1>
      <p className={styles.photoBox}>{t.photo}</p>
      {rows.map(([title, lines]) => (
        <section key={title}>
          <h2>{title}</h2>
          <dl>
            {lines.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <div className={styles.signs}>
        {[t.signOwner, t.signTenant, t.placeDate].map((label) => (
          <p key={label}>{label}</p>
        ))}
      </div>
      <p className={styles.paperFoot}>{t.foot}</p>
    </article>
  );
}
