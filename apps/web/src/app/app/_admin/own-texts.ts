import type { Changed } from '../../../lib/changed-texts';
import { withChanges } from '../../../lib/changed-texts';
import type { Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';

type InLanguages = Record<Locale, string | null>;
/** One text of Aangan: ours, and what stands there now. The same words in several places are one text with several keys. */
export interface OwnText {
  keys: string[];
  /** null = it does not exist in this language. */
  was: InLanguages;
  now: InLanguages;
}
/** What opens in one card. */
export interface OwnLine {
  id: string;
  /** What it is, where its words do not say it ("Subject"). */
  label?: string;
  texts: OwnText[];
}
export interface OwnGroup {
  id: string;
  name: string;
  sub?: string;
  icon: string;
  /** Where it can be seen. */
  link?: string;
  lines: OwnLine[];
}
export const isChanged = ({ was, now }: OwnText): boolean => was.en !== now.en || was.hi !== now.hi || was.gu !== now.gu;

/** One text of the language files by its key; undefined = there is none. */
function textAt(node: unknown, key: string): string | undefined {
  if (typeof node !== 'object' || node === null) return undefined;
  const tree = node as Record<string, unknown>;
  if (Object.hasOwn(tree, key)) return typeof tree[key] === 'string' ? tree[key] : undefined;
  const part = Object.keys(tree).find((k) => key.startsWith(`${k}.`));
  return part === undefined ? undefined : textAt(tree[part], key.slice(part.length + 1));
}
/** On the server of the website: a text of the language files as it was and as it is. */
export function ownText(all: Record<Locale, Messages>, changed: Changed, key: string): OwnText {
  const of = (l: Locale) => textAt(all[l], key)?.trim() ?? null;
  const now = (l: Locale) => (changed[l][key] === undefined ? of(l) : (textAt(withChanges(all[l], { [key]: changed[l][key] }), key)?.trim() ?? null));
  return { keys: [key], was: { en: of('en'), hi: of('hi'), gu: of('gu') }, now: { en: now('en'), hi: now('hi'), gu: now('gu') } };
}

/** The pages of the website, and the texts on each from top to bottom ("Home page aur website ka content control"). */
export const WEBSITE: readonly { id: 'home' | 'explore' | 'about' | 'directory' | 'events' | 'end'; link: string; keys: readonly string[] }[] = [
  { id: 'home', link: '/', keys: ['site.heroTitle', 'site.first.0', 'site.newest', 'site.viewMore', 'site.listFree'] },
  {
    id: 'explore',
    link: '/explore',
    keys: ['site.whyTitle', 'site.whySub', 'site.whyTags.0', 'site.whyTags.1', ...pairs('site.why', 3), 'site.wantTitle', ...pairs('site.wants', 3), 'site.proTitle', 'site.proSub', ...pairs('site.pros', 4), 'site.joinPro'],
  },
  { id: 'about', link: '/about', keys: ['site.aboutTitle', 'site.aboutText', 'site.howTitle', ...pairs('site.how', 3), 'site.contactTitle', 'site.sent', 'site.sentSub'] },
  { id: 'directory', link: '/directory', keys: ['site.dirTitle', 'site.dirSub', 'site.town.title', 'site.town.sub', 'site.town.none', 'site.town.noneSub'] },
  { id: 'events', link: '/events', keys: ['site.program.title', 'site.program.sub', 'site.program.next', 'site.program.none', 'site.program.noneSub'] },
  { id: 'end', link: '/', keys: ['site.rights'] },
];
function pairs(key: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => [`${key}.${i}.0`, `${key}.${i}.1`]).flat();
}

/** The words that stand ready in WhatsApp when a member taps the button. */
export const WHATSAPP_TEXTS = {
  ask: [
    ['toOwner', 'enquiry.toOwner'],
    ['toBuyer', 'enquiry.toBuyer'],
    ['toProject', 'enquiry.ofProject.toOwner'],
    ['toShop', 'enquiry.ofShop.toOwner'],
    ['fromShop', 'enquiry.ofShop.toBuyer'],
  ],
  share: [
    ['property', 'find.shareText'],
    ['project', 'projects.promote.message'],
    ['myPage', 'brokerHome.myPageText'],
  ],
  invite: [
    ['agreement', 'agreement.b2b.message'],
    ['addForMe', 'agreement.help.message'],
    ['friends', 'help.friends.message'],
    ['friendsOfBroker', 'help.friendsOfBroker.message'],
  ],
} as const;

export const TEXT_GROUPS = ['website', 'login', 'property', 'members', 'aangan'] as const;
export type TextGroupId = (typeof TEXT_GROUPS)[number];
const PARTS: Record<Exclude<TextGroupId, 'members'>, readonly string[]> = {
  website: ['site', 'homeSetup'],
  login: ['login', 'register', 'otp', 'twoFactor', 'lock', 'lockScreen', 'stopped', 'consent', 'invite', 'session'],
  property: ['property', 'project', 'find'],
  aangan: ['dash', 'admin', 'policyEdit', 'tables', 'control', 'demo', 'security', 'team', 'activity', 'staff', 'phones', 'rera', 'shopBadge', 'lists', 'listings', 'loginSet', 'emergency', 'settingsFile', 'download', 'switches', 'watch', 'maps', 'banners', 'switchPanel', 'reset', 'design', 'own', 'records', 'staffPanel', 'tickets', 'care', 'privateData', 'supportRules', 'bannedWords', 'reviews', 'agreementRules', 'memberControl', 'deletions', 'listingHelp', 'checks', 'paperRoom', 'complaints', 'followUp', 'helpContent', 'supportReport', 'staffToday', 'ticketAgreement', 'newsSwitch', 'ownTexts', 'branding'],
};
export const groupOf = (key: string): TextGroupId => (Object.keys(PARTS) as (keyof typeof PARTS)[]).find((g) => PARTS[g].includes(key.split('.')[0] ?? '')) ?? 'members';

export interface WordsAsked {
  q: string;
  group: TextGroupId | null;
  only: boolean;
  page: number;
  rows: number;
}
export interface WordsFound {
  items: OwnText[];
  total: number;
  /** So many are other ones now. */
  changed: number;
}
/** Search in all three languages; the same words in several places stand there once. */
export function findWords(all: Record<Locale, readonly [string, string][]>, changed: Changed, { q, group, only, page, rows }: WordsAsked): WordsFound {
  const [hi, gu] = [new Map(all.hi), new Map(all.gu)];
  const asked = q.trim().toLowerCase();
  const found = new Map<string, OwnText>();
  let other = 0;
  for (const [key, text] of all.en) {
    if (text.trim() === '') continue;
    const was = { en: text.trim(), hi: hi.get(key)?.trim() ?? null, gu: gu.get(key)?.trim() ?? null };
    const now = { en: changed.en[key] ?? was.en, hi: changed.hi[key] ?? was.hi, gu: changed.gu[key] ?? was.gu };
    const own: OwnText = { keys: [key], was, now };
    if (isChanged(own)) other++;
    else if (only) continue;
    if (group && groupOf(key) !== group) continue;
    if (asked && ![now.en, now.hi, now.gu].some((t) => t?.toLowerCase().includes(asked))) continue;
    const same = JSON.stringify([was, now]);
    const before = found.get(same);
    // The server takes 300 places at once.
    if (before && before.keys.length < 300) before.keys.push(key);
    else found.set(before ? `${same}${key}` : same, own);
  }
  const lines = [...found.values()];
  // Short ones first: who looks for "Save" does not want every sentence with it on top.
  if (asked) lines.sort((a, b) => (a.now.en?.length ?? 0) - (b.now.en?.length ?? 0));
  return { items: lines.slice((page - 1) * rows, page * rows), total: lines.length, changed: other };
}
