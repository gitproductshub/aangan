'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { cleanText, EVENT_KINDS, type EventKind, isBannerLink, isBannerText, isHelpText, LIMITS } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import field from '../../../components/TextField.module.css';
import { fill } from '../../../i18n/config';
import { api, type ApiResult } from '../../../lib/api';
import { upload } from '../../../lib/upload';
import { AdSlide } from '../../(site)/_site/AdBanner';
import ad from '../../(site)/_site/AdBanner.module.css';
import { ctaOf } from '../../(site)/_site/ad-link';
import banners from '../_admin/Banners.module.css';
import { type EventTime, momentsOf, timeOf, wrongTime } from '../_admin/event-types';
import events from '../_admin/Events.module.css';
import { EventWhen } from '../_admin/EventWhen';
import { type ChosenPhoto, PhotoPick } from '../_admin/PhotoPick';
import { ReasonDialog } from '../_admin/ReasonDialog';
import { useMember } from '../member-context';
import { type Entry, nameIn } from '../_property/property-types';
import { type AdLink, adPath, type BannerAsk, type EventAsk, type MyPlace, PLACE_ICON } from './promote-types';

const OTHER = 'other';
const OF_ROLE = { CUSTOMER: 'OWNER', BROKER: 'BROKER', BUILDER: 'BUILDER', DEVELOPER: 'DEVELOPER', VENDOR: 'VENDOR' } as const;
const may = (text: string, most: number) => cleanText(text) === '' || isBannerText(text, most);
const or = (text: string) => cleanText(text) || null;

interface Asks {
  /** One that he asked for already, and changes. */
  place?: MyPlace;
  onClose: () => void;
  onDone: () => void;
}
/** Adds or changes it, then its photo. Added already and only the photo did not arrive: the next try goes on from there. */
function useSend(what: 'BANNER' | 'EVENT', place: MyPlace | undefined, photo: ChosenPhoto | null) {
  const added = useRef(place?.ref ?? null);
  return async (body: BannerAsk | EventAsk): Promise<ApiResult<unknown>> => {
    const path = adPath(what);
    const res = await api<{ id: string }>(added.current ? `${path}/${added.current}` : path, { method: 'POST', body });
    if (!res.ok) return res;
    const id = (added.current ??= res.data.id);
    return photo ? upload(`${path}/${id}/photo`, photo.body, () => undefined) : res;
  };
}

/** Where a tap leads: a page of his own, or another website. */
function LinkPick({ link, empty, onLink }: { link: string; /** An event may go without one. */ empty: boolean; onLink: (link: string) => void }) {
  const { messages, locale } = usePreferences();
  const { form: t } = messages.promote;
  const [links, setLinks] = useState<AdLink[] | null>(null);
  const [left, setLeft] = useState(false);
  useEffect(() => {
    void api<{ items: AdLink[] }>('/my-places/links').then((res) => setLinks(res.ok ? res.data.items : []));
  }, []);
  const [other, setOther] = useState(link.startsWith('https://'));
  const pages = (links ?? []).map((l) => ({ value: l.link, label: l.of === 'PAGE' ? fill(t.pageOwn, { n: l.name[locale] }) : l.name[locale] }));
  // One that he chose before and that is not among the newest any more.
  const gone = link && !other && links && !pages.some((p) => p.value === link) ? [{ value: link, label: link }] : [];
  const options = [{ value: '', label: empty ? t.linkNone : t.linkPick }, ...pages, ...gone, { value: OTHER, label: t.linkOther }];
  const value = other ? OTHER : link;
  return (
    <>
      <div>
        <p className={events.label}>
          {t.link}
          {empty ? null : (
            <span className={field.star} aria-hidden="true">
              *
            </span>
          )}
        </p>
        <SelectBox
          className={events.select}
          label={t.link}
          value={value}
          text={options.find((o) => o.value === value)?.label ?? t.linkPick}
          options={options}
          onChange={(next) => {
            setOther(next === OTHER);
            onLink(next === OTHER ? '' : next);
          }}
        />
      </div>
      {other ? <TextField label={t.linkOtherLabel} placeholder="https://" value={link} maxLength={LIMITS.bannerLink} inputMode="url" autoComplete="off" autoCapitalize="none" onChange={(e) => onLink(e.target.value.trim())} onBlur={() => setLeft(true)} help={t.linkHelp} error={left && link !== '' && !link.startsWith('https://') ? t.linkHelp : undefined} /> : null}
    </>
  );
}
const linkOk = (link: string) => isBannerLink(link) && (link.startsWith('https://') || link.startsWith('/'));

/** "Make a banner": photo first, two lines, where the button goes, and how it will look. */
export function BannerAskDialog({ place, onClose, onDone }: Asks) {
  const { messages } = usePreferences();
  const { promote: t, banners: b } = messages;
  const { role, fullName } = useMember();
  const before = place?.ad as BannerAsk | undefined;
  const [texts, setTexts] = useState({ title: before?.title ?? '', line: before?.line ?? '', place: before?.place ?? '', price: before?.price ?? '' });
  const [link, setLink] = useState(before?.link ?? '');
  const [photo, setPhoto] = useState<ChosenPhoto | null>(null);
  const [left, setLeft] = useState<Partial<Record<keyof typeof texts, true>>>({});
  const send = useSend('BANNER', place, photo);
  const picture = photo?.url ?? place?.photo;
  const most = { title: LIMITS.bannerTitle, line: LIMITS.bannerLine, place: LIMITS.bannerSmall, price: LIMITS.bannerSmall };
  const fine = (name: keyof typeof texts) => (name === 'title' ? isBannerText(texts.title, most.title) : may(texts[name], most[name]));
  const field = (name: keyof typeof texts): ReactNode => (
    <TextField key={name} label={name === 'title' ? b.title_ : b[name]} star={name === 'title'} placeholder={b.ph[name]} value={texts[name]} maxLength={most[name]} autoComplete="off" onChange={(e) => setTexts({ ...texts, [name]: e.target.value })} onBlur={() => setLeft({ ...left, [name]: true })} help={name === 'title' ? undefined : b.mayBeEmpty} error={left[name] && texts[name] !== '' && !fine(name) ? b.short : undefined} />
  );
  return (
    <ReasonDialog
      title={place ? t.form.bannerChange : t.form.banner}
      sub={t.first}
      button={t.form.send}
      noReason
      blocked={!picture || !(['title', 'line', 'place', 'price'] as const).every(fine) || !linkOk(link)}
      send={() => send({ title: texts.title, line: or(texts.line), place: or(texts.place), price: or(texts.price), link })}
      onClose={onClose}
      onDone={onDone}
    >
      <PhotoPick picture={picture} empty={<Icon path={PLACE_ICON.BANNER} size={24} />} words={b} onChoose={setPhoto} />
      {field('title')}
      {field('line')}
      <LinkPick link={link} empty={false} onLink={setLink} />
      {field('place')}
      {field('price')}
      <div>
        <p className={banners.label}>{b.preview}</p>
        {/* Only to look at: its button goes nowhere from here. */}
        <div className={`${ad.banner} ${banners.preview}`} inert>
          <AdSlide slide={{ kind: OF_ROLE[role as keyof typeof OF_ROLE], title: cleanText(texts.title) || b.ph.title, line: cleanText(texts.line), by: role === 'CUSTOMER' ? null : fullName, place: cleanText(texts.place), price: cleanText(texts.price), word: ctaOf(link), photo: picture ? <img src={picture} alt="" /> : <Icon path={PLACE_ICON.BANNER} size={60} strokeWidth={1.2} /> }} />
        </div>
      </div>
    </ReasonDialog>
  );
}

/** "Add an event": an offer, an expo or a seminar, in the language he writes in. */
export function EventAskDialog({ place, onClose, onDone }: Asks) {
  const { messages, locale } = usePreferences();
  const { promote: t, events: e, banners: b, site } = messages;
  const before = place?.ad as EventAsk | undefined;
  const [kind, setKind] = useState<EventKind>(before?.kind ?? 'OFFER');
  const [title, setTitle] = useState(before?.title ?? '');
  const [about, setAbout] = useState(before?.about ?? '');
  const [time, setTime] = useState<EventTime>(() => timeOf(before));
  const [cityId, setCityId] = useState(before?.cityId ?? '');
  const [where, setWhere] = useState(before?.place ?? '');
  const [link, setLink] = useState(before?.link ?? '');
  const [photo, setPhoto] = useState<ChosenPhoto | null>(null);
  const [cities, setCities] = useState<Entry[]>([]);
  const [left, setLeft] = useState<Partial<Record<'title' | 'about' | 'where', true>>>({});
  const send = useSend('EVENT', place, photo);
  useEffect(() => {
    void api<Entry[]>('/lists/CITY').then((res) => res.ok && setCities(res.data));
  }, []);
  const places = [{ value: '', label: site.program.everywhere }, ...cities.map((c) => ({ value: c.id, label: nameIn(c, locale) }))];
  const moments = wrongTime(kind, time) === null ? momentsOf(kind, time) : null;
  // Nobody pays for yesterday.
  const ready = moments !== null && Date.parse(moments.endsAt) > Date.now();
  const titleOk = isBannerText(title, LIMITS.eventTitle);
  const aboutOk = isHelpText(about, LIMITS.eventAbout);
  return (
    <ReasonDialog
      title={place ? t.form.eventChange : t.form.event}
      sub={t.first}
      button={t.form.send}
      noReason
      blocked={!ready || !titleOk || !aboutOk || !may(where, LIMITS.eventPlace) || (link !== '' && !linkOk(link))}
      send={() => send({ kind, title, about, cityId: cityId || null, place: or(where), ...moments!, link: link || null })}
      onClose={onClose}
      onDone={onDone}
    >
      <div>
        <p className={events.label}>{e.kind}</p>
        <OptionGroup label={e.kind} value={kind} onChange={setKind} options={EVENT_KINDS.map((value) => ({ value, label: site.program.kinds[value] }))} />
      </div>
      <TextField label={b.title_} star value={title} maxLength={LIMITS.eventTitle} autoComplete="off" onChange={(x) => setTitle(x.target.value)} onBlur={() => setLeft({ ...left, title: true })} help={t.form.aboutHelp} error={left.title && title !== '' && !titleOk ? b.short : undefined} />
      <TextArea label={e.about} star rows={4} value={about} maxLength={LIMITS.eventAbout} onChange={(x) => setAbout(x.target.value)} onBlur={() => setLeft({ ...left, about: true })} error={left.about && about !== '' && !aboutOk ? b.short : undefined} />
      <EventWhen star kind={kind} time={time} onTime={setTime} />
      <div>
        <p className={events.label}>{e.city}</p>
        <SelectBox className={events.select} label={e.city} text={places.find((c) => c.value === cityId)?.label ?? ''} value={cityId} options={places} onChange={setCityId} />
      </div>
      <TextField label={e.place} value={where} maxLength={LIMITS.eventPlace} autoComplete="off" onChange={(x) => setWhere(x.target.value)} onBlur={() => setLeft({ ...left, where: true })} help={b.mayBeEmpty} error={left.where && !may(where, LIMITS.eventPlace) ? b.short : undefined} />
      <LinkPick link={link} empty onLink={setLink} />
      <PhotoPick first={false} picture={photo?.url ?? place?.photo} empty={<Icon path={PLACE_ICON.EVENT} size={24} />} words={{ photoAdd: b.photoAdd, photoNext: b.photoNext, photoHelp: e.photoHelp }} onChoose={setPhoto} />
    </ReasonDialog>
  );
}
