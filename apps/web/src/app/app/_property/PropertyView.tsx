'use client';

import type { ReactNode } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import look from '../../../components/property/Look.module.css';
import { Part, PropertyLook } from '../../../components/property/PropertyLook';
import { PIN } from '../_admin/MemberRows';
import { MapOnTap } from './MapOnTap';
import { Papers } from './MediaBlocks';
import { PinMap } from './PinBox';
import styles from './Property.module.css';
import { type ListingFull, wordsFor } from './property-types';

const LOCK = 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4';
const FILE = 'M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z';

/**
 * Everything about one property, for its owner, the other side of its agreement and Super Admin: the page of the website (owner rule 26/12/2026), and at its end
 * the papers and the full address. `side` = what can be done with it.
 */
export function PropertyView({ listing, state = null, side = null, narrow }: { listing: ListingFull; state?: ReactNode; side?: ReactNode; /** It stands in a column of another page. */ narrow?: boolean }) {
  const t = wordsFor(usePreferences().messages.property, listing);
  const papers = listing.files.filter((f) => f.kind === 'PDF');
  const { status, address, survey, pin } = listing;
  const sold = status === 'SOLD';
  return (
    <PropertyLook panel narrow={narrow} sideFirst listing={{ ...listing, sold, confirmedAt: status === 'LIVE' ? listing.confirmedAt : null }} state={sold ? null : state} side={side}>
      {papers.length > 0 ? (
        <Part icon={FILE} title={t.files.papers}>
          <div className={look.inside}>
            <Papers list={papers} />
            <p className={styles.private}>
              <Icon path={LOCK} size={15} />
              {t.files.papersHelp}
            </p>
          </div>
        </Part>
      ) : null}
      {address || pin || survey ? (
        <Part icon={PIN} title={address ? t.fields.address : survey ? t.fields.survey : t.map.title}>
          <div className={look.inside}>
            {address ? <p className={styles.nowText}>{address}</p> : null}
            {survey ? <p className={styles.nowText}>{address ? `${t.fields.survey}: ${survey}` : survey}</p> : null}
            {pin ? (
              <>
                <MapOnTap>
                  <PinMap pin={pin} />
                </MapOnTap>
                <a className={styles.toMaps} href={`https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lng}`} target="_blank" rel="noreferrer">
                  {t.map.google}
                  <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
                </a>
              </>
            ) : null}
            <p className={styles.private}>
              <Icon path={LOCK} size={15} />
              {t.addressHelp}
            </p>
          </div>
        </Part>
      ) : null}
    </PropertyLook>
  );
}

/** One button of the card at the side. */
export function Act({ icon, text, first, red, disabled, onClick }: { icon: string; text: string; first?: boolean; red?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={[styles.act, first && styles.first, red && styles.red].filter(Boolean).join(' ')} disabled={disabled} onClick={onClick}>
      <Icon path={icon} size={18} strokeWidth={1.9} />
      {text}
    </button>
  );
}
