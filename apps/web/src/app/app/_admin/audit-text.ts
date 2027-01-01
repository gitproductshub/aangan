import type { Messages } from '../../../i18n/messages';
import { fill } from '../../../i18n/config';
import { dayDate, minuteText } from '../../../lib/date';
import { rupees } from '../../../lib/money';
import { daysText as daysOfWeek } from '../../../lib/support-hours';
import type { AuditFact, AuditRow } from './control-types';
import { days as daysText } from './member-types';
import { COMPANY } from './payment-types';

/** A role of the PDF is stored by its key, one of Super Admin by its name. */
export const staffRoleName = (m: Messages, keyOrName: string) => (m.staff.names as Record<string, string>)[keyOrName] ?? keyOrName;

/** "9 support hours". */
export const hoursN = (t: Messages['supportRules'], n: number): string => (n === 1 ? t.hour : fill(t.hoursN, { n }));

/** What happened, in words. An action this version does not know yet is shown by its name (never hidden: it is a record). */
export function actionText(m: Messages, action: string): string {
  const known: Record<string, string> = { ...m.admin.done, ...m.activity.done };
  return known[action] ?? action;
}

/** The names a plan came with; Super Admin may have given it another one since. */
const TIER_NAMES: Record<string, string> = { BASIC: 'Basic', NORMAL: 'Normal', PREMIUM: 'Premium' };

function valueText(m: Messages, fact: AuditFact, value: string, locale: string): string {
  switch (fact.what) {
    case 'state':
      return (m.admin.state as Record<string, string>)[value] ?? value;
    case 'download':
      return (m.download.kinds as Record<string, string>)[value] ?? value;
    case 'from':
    case 'until':
      return dayDate(value);
    case 'days':
    case 'demoDays':
    case 'loginDays':
      return daysText(Number(value), locale);
    case 'twoFactor':
    case 'demoOn':
    case 'planOn':
    case 'switchPanel':
      return value === 'true' ? m.security.on : m.security.off;
    case 'privateData':
      return value === 'true' ? m.security.on : m.security.off;
    case 'privateBrokers':
      return value === 'all' ? m.privateData.everyone : value;
    case 'answerDays':
      return value === '1' ? m.agreementRules.daysOne : m.agreementRules.daysN.replace('{n}', value);
    case 'kindOn':
    case 'kindOff':
      return (m.agreementRules.kinds as Record<string, string[]>)[value]?.[0] ?? value;
    case 'supportHours':
      return value.split('-').map((h) => minuteText(Number(h) * 60)).join(' – ');
    case 'supportDays':
      return daysOfWeek(m.supportHours, value.split(',').map(Number), locale, 'short');
    case 'answerUrgent':
    case 'answerNormal':
      return hoursN(m.supportRules, Number(value));
    case 'lateUp':
      return value === '0' ? m.supportRules.never : hoursN(m.supportRules, Number(value));
    case 'closesAfter':
    case 'staffDays':
      return daysText(Number(value), locale);
    case 'kindUrgent':
    case 'kindNormal':
    case 'kindClosed':
    case 'kindOpen':
      return (m.support.kinds as Record<string, string>)[value] ?? value;
    case 'supportPhone':
    case 'supportWhatsapp':
      return value === '-' ? m.supportRules.none : value;
    case 'homeNewest':
      return value === '0' ? m.ownTexts.none : value;
    case 'brand':
      return (m.branding.parts as Record<string, string>)[value] ?? value;
    case 'demoStart':
      return value === 'APPROVAL' ? m.demo.startApp : m.demo.startReg;
    case 'provider':
      return (m.loginSet.values as Record<string, string>)[value] ?? value;
    case 'payMethod':
    case 'payKeys': {
      const [company, mode] = value.split('.');
      const name = COMPANY[company as keyof typeof COMPANY] ?? company;
      return mode ? `${name} (${m.paySet.modes[mode as 'TEST']})` : name;
    }
    case 'mapProvider':
      return (m.maps.names as Record<string, string>)[value] ?? value;
    case 'ticketState':
      return (m.tickets.states as Record<string, string>)[value] ?? value;
    case 'ticketKind':
      return (m.support.kinds as Record<string, string>)[value] ?? value;
    case 'complaint':
      return (m.complaints.kinds as Record<string, string>)[value] ?? value;
    case 'complaintEnd':
      return (m.complaints.ends as Record<string, string>)[value] ?? value;
    case 'ticketPriority':
      return (m.tickets.priorities as Record<string, string>)[value] ?? value;
    case 'talkKind':
      return m.care.kinds[value as keyof typeof m.care.kinds] ?? value;
    case 'talkResult':
      return m.care.results[value as keyof typeof m.care.results] ?? value;
    case 'price':
      return rupees(Number(value));
    case 'corrected':
      return value === 'photos' ? m.property.files.photos : ((m.property.fields as Record<string, string>)[value] ?? value);
    case 'ticketSent':
      return value in m.tickets.sentTo ? m.tickets.sentTo[value as keyof typeof m.tickets.sentTo] : value;
    case 'paper':
      return (m.project.papers.names as Record<string, string>)[value] ?? value;
    case 'staffRole':
      return staffRoleName(m, value);
    case 'scope':
      return (m.staff.scopes as Record<string, string[]>)[value]?.[0] ?? value;
    case 'rightOn':
    case 'rightOff':
      return (m.staff.rights as Record<string, string>)[value] ?? value;
    case 'plan': {
      const [role = '', tier = ''] = value.split('.');
      return [(m.panel.role as Record<string, string>)[role] ?? role, TIER_NAMES[tier] ?? tier].join(' · ');
    }
    case 'planHas':
    case 'planLacks':
      return (m.switches.names as Record<string, string>)[value] ?? value;
    case 'paidPlace':
      return (m.promote.names as Record<string, string>)[value] ?? value;
    case 'planPrice':
      return rupees(Number(value));
    default:
      if (fact.what.startsWith('plan_')) return value === 'none' ? m.plans.none : value;
      if (fact.what.startsWith('stop_')) return value === 'true' ? m.emergency.running : m.emergency.off;
      return fact.what.startsWith('feature_') ? (value === 'ON' ? m.switches.on : ((m.switches.looks as Record<string, string>)[value] ?? value)) : value;
  }
}

const numberName = (m: Messages, what: string): string | undefined => (what === 'photos' ? m.property.files.photos : (m.plans.numbers as Record<string, string | object>)[what]?.toString());

/** "Broker · Demo days: 7 days → 10 days". */
export function factText(m: Messages, fact: AuditFact, locale: string): string {
  const role = fact.role ? (m.panel.role as Record<string, string>)[fact.role] : undefined;
  const values = [fact.from, fact.to].filter((v) => v !== null).map((v) => valueText(m, fact, v, locale));
  const name = fact.what.startsWith('plan_') ? numberName(m, fact.what.slice(5)) : fact.what.startsWith('feature_') ? (m.switches.names as Record<string, string>)[fact.what.slice(8)] : fact.what.startsWith('stop_') ? (m.emergency.names as Record<string, string>)[fact.what.slice(5)] : fact.what.startsWith('limit_') ? (m.watch.names as Record<string, string>)[fact.what.slice(6)] : m.activity.fact[fact.what as keyof typeof m.activity.fact];
  return `${[role, name].filter(Boolean).join(' · ')}: ${values.join(' → ')}`;
}

/** Kinds of news and of agreements: taken back, "on" becomes "off". */
const TURNED: Partial<Record<string, AuditFact['what']>> = { planHas: 'planLacks', planLacks: 'planHas', newsOn: 'newsOff', newsOff: 'newsOn', kindOn: 'kindOff', kindOff: 'kindOn', wordOn: 'wordOff', wordOff: 'wordOn', kindUrgent: 'kindNormal', kindNormal: 'kindUrgent', kindClosed: 'kindOpen', kindOpen: 'kindClosed' };

/** What would happen when this entry is taken back, for the question before it. */
export const backLines = (m: Messages, facts: AuditFact[], locale: string): string[] =>
  facts.flatMap((f) => {
    const what = TURNED[f.what];
    if (what) return [factText(m, { ...f, what }, locale)];
    return f.from === null ? [] : [factText(m, { ...f, from: f.to, to: f.from }, locale)];
  });

/** The lines of one entry that the short view leaves out. */
export function detailLines(m: Messages, row: AuditRow, locale: string): string[] {
  return [...row.facts.map((f) => factText(m, f, locale)), ...(row.reason ? [m.activity.reason.replace('{r}', row.reason)] : [])];
}

/** The rows under the day they belong to. */
export function byDay(rows: AuditRow[]): { day: string; rows: AuditRow[] }[] {
  const out: { day: string; rows: AuditRow[] }[] = [];
  for (const row of rows) {
    const day = new Date(row.at).toDateString();
    const last = out.at(-1);
    if (last?.day === day) last.rows.push(row);
    else out.push({ day, rows: [row] });
  }
  return out;
}
