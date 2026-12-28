'use client';

import { type ReactNode, useRef, useState } from 'react';
import { BANNER_KINDS, type BannerKind, cleanText, isBannerLink, isBannerText, LIMITS } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { OptionGroup } from '../../../components/OptionGroup';
import { usePreferences } from '../../../components/PreferencesProvider';
import { Switch } from '../../../components/Switch';
import { TextField } from '../../../components/TextField';
import { api, type ApiResult } from '../../../lib/api';
import { MEGAPHONE } from '../../../lib/page-icons';
import { smallPhoto } from '../../../lib/shrink';
import { upload } from '../../../lib/upload';
import { AdSlide } from '../../(site)/_site/AdBanner';
import ad from '../../(site)/_site/AdBanner.module.css';
import { ctaOf } from '../../(site)/_site/ad-link';
import styles from './Banners.module.css';
import { ReasonDialog } from './ReasonDialog';

/** GET /admin/banners (apps/api/src/admin/banners.service.ts). */
export interface Banner {
  id: string;
  kind: BannerKind;
  title: string;
  line: string | null;
  by: string | null;
  place: string | null;
  price: string | null;
  link: string;
  photo: string | null;
  shown: boolean;
}
const TEXTS = [
  ['title', LIMITS.bannerTitle],
  ['line', LIMITS.bannerLine],
  ['by', LIMITS.bannerSmall],
  ['place', LIMITS.bannerSmall],
  ['price', LIMITS.bannerSmall],
] as const;
type Text = (typeof TEXTS)[number][0];

/** A page of our own website that is not there: said now, not by a visitor. Every other address is his own to check. */
const isGone = async (link: string) => link.startsWith('/') && (await fetch(link, { method: 'HEAD' }).then((r) => r.status === 404, () => false));

/** A new ad, or one that is changed: what it says, its photo, and how it looks on a phone. */
export function BannerDialog({ banner, onClose, onDone }: { banner?: Banner; onClose: () => void; onDone: () => void }) {
  const { messages } = usePreferences();
  const t = messages.banners;
  const [kind, setKind] = useState<BannerKind>(banner?.kind ?? 'BUILDER');
  const [texts, setTexts] = useState<Record<Text, string>>({ title: banner?.title ?? '', line: banner?.line ?? '', by: banner?.by ?? '', place: banner?.place ?? '', price: banner?.price ?? '' });
  const [link, setLink] = useState(banner?.link ?? '');
  const [shown, setShown] = useState(banner?.shown ?? true);
  const [photo, setPhoto] = useState<{ body: Blob; url: string } | null>(null);
  const [left, setLeft] = useState<Partial<Record<Text | 'link', true>>>({});
  const box = useRef<HTMLInputElement>(null);
  /** Added already; only the photo did not arrive: the next try goes on from there. */
  const added = useRef(banner?.id);

  const ok = (field: Text, most: number) => (field !== 'title' && cleanText(texts[field]) === '') || isBannerText(texts[field], most);
  const picture = photo?.url ?? banner?.photo;
  const send = async (): Promise<ApiResult<unknown>> => {
    if (await isGone(link)) return { ok: false, status: 0, error: { code: 'BANNER_LINK_GONE' } };
    const or = (field: Text) => cleanText(texts[field]) || null;
    const body = { kind, title: texts.title, line: or('line'), by: or('by'), place: or('place'), price: or('price'), link };
    const res = await api<{ id: string }>(added.current ? `/admin/banners/${added.current}` : '/admin/banners', { method: 'POST', body });
    if (!res.ok) return res;
    const id = (added.current ??= res.data.id);
    if (photo) {
      const sent = await upload(`/admin/banners/${id}/photo`, photo.body, () => undefined);
      if (!sent.ok) return sent;
    }
    return shown === (banner?.shown ?? false) ? res : api(`/admin/banners/${id}/${shown ? 'on' : 'off'}`, { method: 'POST' });
  };
  /** Made small at once, so he sees what goes up. */
  const choose = async (file: File) => {
    const body = await smallPhoto(file);
    const reader = new FileReader();
    reader.onload = () => setPhoto({ body, url: String(reader.result) });
    reader.readAsDataURL(body);
  };
  const field = (name: Text, most: number): ReactNode => (
    <TextField
      key={name}
      label={name === 'title' ? t.title_ : t[name]}
      placeholder={t.ph[name]}
      value={texts[name]}
      maxLength={most}
      autoComplete="off"
      onChange={(e) => setTexts({ ...texts, [name]: e.target.value })}
      onBlur={() => setLeft({ ...left, [name]: true })}
      help={name === 'title' ? undefined : t.mayBeEmpty}
      error={left[name] && texts[name] !== '' && !ok(name, most) ? t.short : undefined}
    />
  );
  return (
    <ReasonDialog title={banner ? t.changeTitle : t.add} sub={t.formSub} button={messages.staff.save} noReason blocked={!picture || !TEXTS.every(([name, most]) => ok(name, most)) || !isBannerLink(link)} send={send} onClose={onClose} onDone={onDone}>
      <div className={styles.photoRow}>
        <span className={styles.formThumb}>{picture ? <img src={picture} alt="" className={styles.thumb} /> : <Icon path={MEGAPHONE} size={24} />}</span>
        <div>
          <button type="button" data-first onClick={() => box.current?.click()}>
            {picture ? t.photoNext : t.photoAdd}
          </button>
          <p>{t.photoHelp}</p>
        </div>
        <input
          ref={box}
          type="file"
          accept="image/*"
          hidden
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // The same file may be chosen again.
            e.target.value = '';
            if (file) void choose(file);
          }}
        />
      </div>
      <div>
        <p className={styles.label}>{t.kind}</p>
        <OptionGroup label={t.kind} value={kind} onChange={setKind} options={BANNER_KINDS.map((value) => ({ value, label: t.kinds[value] }))} />
      </div>
      {TEXTS.slice(0, 2).map(([name, most]) => field(name, most))}
      <TextField
        label={t.link}
        placeholder="/projects"
        value={link}
        maxLength={LIMITS.bannerLink}
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        onChange={(e) => {
          // Copied from the browser: only the page, so the link still works when the website gets another address.
          const typed = e.target.value.trim();
          const own = window.location.origin;
          setLink(typed === own ? '/' : typed.startsWith(`${own}/`) ? typed.slice(own.length) : typed);
        }}
        onBlur={() => setLeft({ ...left, link: true })}
        help={t.linkHelp}
        error={left.link && link !== '' && !isBannerLink(link) ? t.linkHint : undefined}
      />
      {TEXTS.slice(2).map(([name, most]) => field(name, most))}
      <Switch label={t.onSite} on={shown} onText={t.on} offText={t.off} onChange={setShown} />
      <div>
        <p className={styles.label}>{t.preview}</p>
        {/* Only to look at: its button goes nowhere from here. */}
        <div className={`${ad.banner} ${styles.preview}`} inert>
          <AdSlide slide={{ kind, title: cleanText(texts.title) || t.ph.title, line: cleanText(texts.line), by: cleanText(texts.by), place: cleanText(texts.place), price: cleanText(texts.price), word: ctaOf(link), photo: picture ? <img src={picture} alt="" /> : <Icon path={MEGAPHONE} size={60} strokeWidth={1.2} /> }} />
        </div>
      </div>
    </ReasonDialog>
  );
}
