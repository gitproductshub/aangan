import type { ListingLine } from '../_property/property-types';

/** Aangan's own properties (apps/api/src/agreements/own.service.ts). One on the website and in the network stands in both lists. */
export const OWN_TABS = ['saved', 'website', 'network', 'broker', 'sold', 'over'] as const;
export type OwnTab = (typeof OWN_TABS)[number];
export type OwnNumbers = Record<OwnTab, number> & { enquiries: number; agreements: number };
export interface OwnLine extends ListingLine {
  network: boolean;
  /** Brokers who have it by an agreement, and those who did not answer yet. */
  brokers: number;
  asked: number;
}
export interface OwnDone {
  done: number;
  left: { id: string; why: 'NOT_COMPLETE' | 'NOT_NOW' }[];
}
export type OwnAct = 'publish' | 'network' | 'give' | 'unpublish';
/** What can be done with several of a tab at once. */
export const ACTS_OF: Record<OwnTab, OwnAct[]> = {
  saved: ['publish', 'network', 'give'],
  website: ['network', 'give', 'unpublish'],
  network: ['publish', 'give', 'unpublish'],
  broker: ['publish', 'network', 'unpublish'],
  sold: [],
  over: [],
};
/** The form of the network or of one broker, for the properties that are chosen. */
export const formOf = (act: 'network' | 'give', ids: string[]): string => `/app/listings/${act === 'network' ? 'to-network' : 'to-broker'}?ids=${ids.join(',')}`;
/** Only for these: it stands in the address. */
export const idsOf = (text: string | undefined): string[] => [...new Set((text ?? '').split(',').filter((id) => /^[0-9a-f-]{36}$/.test(id)))].slice(0, 50);
