'use client';

import { DIARY } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Link from 'next/link';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { usePreferences } from '../../../components/PreferencesProvider';
import look from '../../../components/property/Look.module.css';
import { Part, PropertyLook } from '../../../components/property/PropertyLook';
import { fill } from '../../../i18n/config';
import { PIN } from '../_admin/MemberRows';
import { useRefresh } from '../_admin/useRefresh';
import { PhoneLinks } from '../_enquiry/ContactLinks';
import guide from '../_customer/Guide.module.css';
import { AskCard } from '../_property/AskCard';
import { PutUp } from '../_network/PutUp';
import { BIN } from '../_property/DeleteDraft';
import { Choose, PICTURES } from '../_property/MediaBlocks';
import media from '../_property/Media.module.css';
import property from '../_property/Property.module.css';
import { Act } from '../_property/PropertyView';
import styles from './Diary.module.css';
import { lookOf, type PrivateFull } from './diary-types';
import { AddNote, NoteLines } from './NoteLines';
import { NotThere } from './NotThere';
import { useOne, useRemove } from './useDiary';
import { useSend } from './useSend';

const PEN = 'M4 20h4l10.5-10.5a2.828 2.828 0 1 0-4-4L4 16v4M13.5 6.5l4 4';
const BOOK = 'M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 13h6M9 17h4';

/** One private property: the page that every property has, and beside it whose it is; the photos, the address and the notes are only here. */
export function PrivatePage({ id }: { id: string }) {
  const { messages } = usePreferences();
  const t = messages.diary;
  const router = useRouter();
  const remove = useRemove();
  const { one: p, failed, load } = useOne<PrivateFull>(`property/${id}`);
  useRefresh(load);
  const { send, going, wrong } = useSend(load);
  const [asking, setAsking] = useState<'all' | { photo: string } | null>(null);
  if (!p || failed === 'gone') return <NotThere failed={failed} back="/app/diary/property" onRetry={() => void load()} />;
  const { owner } = p;
  const room = DIARY.photos - p.photos.length;
  const side = (
    <>
    <section className={`${property.card} ${property.part}`} aria-label={t.kinds.OWNER}>
      <h3 className={property.partTitle}>{t.kinds.OWNER}</h3>
      {owner ? (
        <>
          <Link href={`/app/diary/contacts/${owner.id}`} className={styles.owner}>
            <b>{owner.name}</b>
            <Icon path={ICON.chevronRight} size={18} />
          </Link>
          {owner.phone ? <PhoneLinks phone={`+91${owner.phone}`} words={fill(messages.book.waHello, { n: owner.name })} /> : <p className={property.nowText}>{messages.book.noPhone}</p>}
        </>
      ) : (
        <p className={property.nowText}>{t.noOwner}</p>
      )}
      <div className={property.acts}>
        <Act icon={PEN} text={t.propertyChange} first onClick={() => router.push(`/app/diary/property/${id}/edit`)} />
        <Act icon={BIN} text={t.propertyDelete} red onClick={() => setAsking('all')} />
      </div>
    </section>
    <PutUp property={p} />
    </>
  );
  return (
    <>
      <PropertyLook panel sideFirst listing={lookOf(p)} state={<Badge tone="off">{t.private}</Badge>} side={side}>
        {p.address ? (
          <Part icon={PIN} title={t.address}>
            <div className={look.inside}>
              <p className={property.nowText}>{p.address}</p>
            </div>
          </Part>
        ) : null}
        <Part icon={PICTURES} title={t.photos}>
          <div className={look.inside}>
            <p className={property.hint}>{fill(t.photosHelp, { n: DIARY.photos })}</p>
            {p.photos.length > 0 ? (
              <ul className={styles.thumbs}>
                {p.photos.map((photo, i) => (
                  <li key={photo.id}>
                    <img src={photo.small} alt="" loading="lazy" />
                    <button type="button" aria-label={`${t.delete}: ${fill(messages.property.files.photoOf, { n: i + 1 })}`} onClick={() => setAsking({ photo: photo.id })}>
                      <Icon path={BIN} size={17} strokeWidth={1.9} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {going ? (
              <p className={media.goingLine} role="status">
                <b>{fill(t.sending, { a: going.at, b: going.of })}</b>
              </p>
            ) : room > 0 ? (
              <Choose icon={PICTURES} text={t.addPhotos} accept="image/*" many onChoose={(files) => void send(`property/${id}/photos`, 'PHOTO', files, room)} />
            ) : null}
            {wrong ? <OneLine className={guide.failed}>{wrong}</OneLine> : null}
          </div>
        </Part>
        <Part icon={BOOK} title={t.notes}>
          <div className={look.inside}>
            {p.notes.length > 0 ? <NoteLines notes={p.notes} plain /> : <p className={property.nowText}>{messages.book.noNotes}</p>}
            <AddNote look="big" about={{ contactId: null, propertyId: id }} />
          </div>
        </Part>
      </PropertyLook>
      {asking ? (
        <AskCard
          danger
          title={t.deleteAsk}
          sub={asking === 'all' ? t.propertyDeleteSub : messages.property.files.removeAsk.sub}
          button={t.delete}
          yes={async () => {
            if (asking === 'all') return remove(`property/${id}`, () => router.replace('/app/diary/property'));
            const failure = await remove(`files/${asking.photo}`);
            if (failure === null) setAsking(null);
            return failure;
          }}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </>
  );
}
