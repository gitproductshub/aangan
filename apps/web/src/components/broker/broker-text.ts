import { fill } from '../../i18n/config';
import type { Messages } from '../../i18n/en';
import type { BrokerCard } from './BrokerFace';

type Words = Messages['site']['brokers'];

export const yearsText = (years: number, t: Words): string => fill(t.years[Math.min(years, 2)] ?? '', { n: years });
/** "12 years · 3 sold or rented out": what there is of it. */
export const brokerFacts = ({ years, sold }: Pick<BrokerCard, 'years' | 'sold'>, t: Words): string => [years !== null && yearsText(years, t), sold > 0 && fill(t.sold, { n: sold })].filter(Boolean).join('  ·  ');
