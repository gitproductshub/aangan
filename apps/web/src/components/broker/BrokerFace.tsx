import { initials } from '../../lib/panel-nav';
import styles from './BrokerFace.module.css';

/** What everybody may know of a broker (apps/api/src/broker/broker-cards.ts). */
export interface BrokerCard {
  name: string;
  city: string | null;
  office: string | null;
  years: number | null;
  photo: string | null;
  /** Sold or rented out through this broker. */
  sold: number;
  areas: { en: string; hi: string | null; gu: string | null }[];
}

/** The picture of a broker, else the first letters of the name. The size comes from the place it stands in. */
export function BrokerFace({ name, photo, className }: { name: string; photo: string | null; className?: string }) {
  return (
    <span className={[styles.face, className].filter(Boolean).join(' ')} aria-hidden="true">
      {photo ? <img src={photo} alt="" /> : initials(name)}
    </span>
  );
}
