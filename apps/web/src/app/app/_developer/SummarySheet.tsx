import { LAND_PAPERS } from '@aangan/validation';
import { usePreferences } from '../../../components/PreferencesProvider';
import { kindsText, type LookedProject, placeText, type ProjectFile, readyText, typeText } from '../../../components/project/project-look';
import { yards } from '../../../components/project/plots';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { numberText, priceText } from '../../../lib/money';
import help from '../_help/Help.module.css';
import { type LandLine, landSize, paperText, stateOf } from './land-types';

const span = ([from, to]: [number, number], word: (n: number) => string) => (from === to ? word(from) : `${word(from)} – ${word(to)}`);

/** The summary on paper: always black on white. In our words never a promise of profit. */
export function SummarySheet({ project: p, company, master, land, words, phone }: { project: LookedProject; company: string; /** The pictures he ticked. */ master: ProjectFile[]; land?: LandLine; words: string | null; phone: string | null }) {
  const { messages, locale } = usePreferences();
  const { summary: t, project: w, lands, site, property } = messages;
  const say = (n: number) => priceText(n, site.money);
  const rows: [string, string | null][] = [
    [t.by, company],
    [t.phone, phone],
    [w.what, kindsText(p, w)],
    [t.place, [p.address, placeText(p, locale)].filter(Boolean).join(', ')],
    [t.stage, [p.stage && w.stages[p.stage], p.stage !== 'READY' && readyText(p, w)].filter(Boolean).join(', ')],
    [w.progress.title, p.progress && `${p.progress.percent}%`],
    [w.reraNumber, p.rera],
    [w.priceFrom, p.from ? say(p.from) : null],
    [t.plots, p.units.total ? fill(w.free, { n: p.units.free, m: p.units.total }) : null],
    [t.papers, p.papers?.length ? fill(t.papersThere, { p: p.papers.map((x) => w.papers.names[x]).join(', ') }) : null],
  ];
  return (
    <article className={help.paper}>
      <h1>{p.name}</h1>
      <Rows rows={rows} />
      {words ? (
        <>
          <h2>{t.words}</h2>
          <p style={{ whiteSpace: 'pre-line' }}>{words}</p>
        </>
      ) : null}
      {p.about ? (
        <>
          <h2>{w.about}</h2>
          <p style={{ whiteSpace: 'pre-line' }}>{p.about}</p>
        </>
      ) : null}
      {p.units.types.length ? (
        <>
          <h2>{w.units}</h2>
          <Rows rows={p.units.types.map((u) => [typeText(u, w, property), [u.area && fill(u.kind === 'PLOT' ? w.sqyd : w.sqft, { n: span(u.area, (n) => numberText(u.kind === 'PLOT' ? yards(n) : n)) }), u.price && span(u.price, say), fill(w.free, { n: u.free, m: u.total })].filter(Boolean).join(', ')])} />
        </>
      ) : null}
      {p.plan.length ? (
        <>
          <h2>{w.payPlan}</h2>
          <Rows rows={p.plan.map((s) => [s.what, `${s.percent}%`])} />
        </>
      ) : null}
      {p.amenities.length ? (
        <>
          <h2>{w.amenities}</h2>
          <p>{p.amenities.map((a) => property.amenity[a]).join(', ')}</p>
        </>
      ) : null}
      {land ? (
        <>
          <h2>{lands.one}</h2>
          <Rows
            rows={[
              [lands.name, land.name],
              [lands.place, [land.address, land.place].filter(Boolean).join(', ')],
              [lands.survey, land.surveys],
              [lands.size, landSize(land, messages)],
              ...LAND_PAPERS.map((x): [string, string | null] => [lands.papersLong[x], land.papers[x].state && [lands.state[stateOf(land, x)], paperText(land, x)].filter(Boolean).join(', ')]),
            ]}
          />
        </>
      ) : null}
      {master.length ? <h2>{w.master}</h2> : null}
      {master.map((f) => (
        // A signed link of our own storage, already in the right size.
        <img key={f.id} src={f.url} alt={w.master} className={help.sheetPicture} />
      ))}
      <p className={help.paperFoot}>
        {fill(t.made, { d: dateText(new Date().toISOString()) })}. {fill(t.care, { n: company })}
      </p>
    </article>
  );
}
function Rows({ rows }: { rows: [string, string | null][] }) {
  return (
    <dl>
      {rows.map(([label, value], i) =>
        value ? (
          <div key={`${label}${i}`}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}
