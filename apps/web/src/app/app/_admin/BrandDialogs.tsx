'use client';

import { type FormEvent, type ReactNode, useRef, useState } from 'react';
import { type Brand, BRAND_COLOR, BRAND_LENGTH, type BrandPicture, cleanText, colorProblem, type InThree, isBrandName, isBrandText, isEmail, isSocialLink, LIMITS, type Social, SOCIALS } from '@aangan/validation';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { fill } from '../../../i18n/config';
import { SOCIAL_NAME } from '../../../lib/brand';
import { PEN, PICTURES } from '../../../lib/page-icons';
import { upload } from '../../../lib/upload';
import { WordsDialog } from '../_content/WordsDialog';
import dialog from '../Settings.module.css';
import admin from './Admin.module.css';
import { type BrandPart, type BrandView, isPicture, OUR_NAMES, type StandardWords } from './brand-draft';
import styles from './Branding.module.css';
import { DialogFrame } from './DialogFrame';
import { adminErrorText } from './member-types';

type Words = 'name' | 'tagline' | 'footer' | 'title' | 'about';
interface Props {
  draft: BrandView;
  standard: StandardWords;
  onClose: () => void;
  /** Only into the preview: nobody else sees it yet. */
  onTake: (change: Partial<Brand>, pictures?: Partial<BrandView['pictures']>) => void;
}

/** One line of the branding, opened: what is chosen here goes into the preview. */
export function BrandDialog({ part, ...props }: Props & { part: BrandPart }) {
  if (isPicture(part)) return <PictureDialog kind={part} {...props} />;
  if (part === 'color') return <ColorDialog {...props} />;
  if (part === 'email') return <EmailDialog {...props} />;
  if (part === 'social') return <SocialDialog {...props} />;
  return <PartWords part={part} {...props} />;
}

function PartWords({ part, draft: { brand }, standard, onClose, onTake }: Props & { part: Words }) {
  const { messages } = usePreferences();
  const t = messages.branding;
  const ours: InThree | null = part === 'name' ? OUR_NAMES : part === 'tagline' ? null : standard[part];
  const most = part === 'name' ? BRAND_LENGTH.name : BRAND_LENGTH[part];
  const now = brand[part] ?? ours ?? { en: '', hi: '', gu: '' };
  const good = (text: string) => (part === 'name' ? isBrandName(text) : isBrandText(text, most));
  const hint = part === 'title' || part === 'about' ? t.hints.google : fill(t.hints[part], { n: most });
  return (
    <WordsDialog
      title={t.parts[part]}
      icon={PEN}
      top={<p className={styles.hint}>{hint}</p>}
      fields={[
        {
          label: t.parts[part],
          most,
          start: now,
          ...(ours && { ours }),
          ...(part === 'footer' || part === 'about' ? { rows: 3 } : {}),
          wrong: (text) => (text === '' ? '' : good(text) ? null : text.length > most ? fill(messages.helpContent.long, { n: most }) : part === 'name' && text.length > 1 ? t.badName : messages.helpContent.short),
        },
      ]}
      bottom={() => (part === 'tagline' && brand.tagline ? <TakeAway onClick={() => onTake({ tagline: null })} /> : null)}
      button={t.toPreview}
      send={async ([texts]) => {
        const next = texts as InThree;
        const isOurs = ours && ours.en === next.en && ours.hi === next.hi && ours.gu === next.gu;
        onTake({ [part]: isOurs ? null : next });
        return { ok: true, data: undefined };
      }}
      onClose={onClose}
      onDone={onClose}
    />
  );
}

function TakeAway({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className={admin.small} onClick={onClick}>
      {usePreferences().messages.branding.takeAway}
    </button>
  );
}

/** The frame of the small ones: a hint, the field, Cancel and "Show in the preview". */
function Small({ part, icon = PEN, ready, busy = false, error = null, children, onSubmit, onClose }: { part: BrandPart; icon?: string; ready: boolean; busy?: boolean; error?: string | null; children: ReactNode; onSubmit: () => void; onClose: () => void }) {
  const { messages } = usePreferences();
  const t = messages.branding;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready && !busy) onSubmit();
  };
  return (
    <DialogFrame title={t.parts[part]} icon={icon} busy={busy} error={error} onClose={onClose}>
      <form onSubmit={submit} noValidate className={admin.stack}>
        <p className={styles.hint}>{part === 'title' || part === 'about' ? t.hints.google : t.hints[part]}</p>
        {children}
        <div className={dialog.actions}>
          <button type="button" className={dialog.cancel} disabled={busy} onClick={onClose}>
            {messages.common.cancel}
          </button>
          <Button type="submit" className={dialog.grow} disabled={!ready || busy}>
            {t.toPreview}
          </Button>
        </div>
      </form>
    </DialogFrame>
  );
}

/** The picture goes to the server at once, as the file itself: made smaller here, what is see-through would turn white. */
function PictureDialog({ kind, draft, onClose, onTake }: Props & { kind: BrandPicture }) {
  const { messages } = usePreferences();
  const t = messages.branding;
  const box = useRef<HTMLInputElement>(null);
  const [now, setNow] = useState({ id: draft.brand[kind], link: draft.pictures[kind] });
  const [sent, setSent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const choose = async (file: File) => {
    setError(null);
    setSent(0);
    const res = await upload<{ id: string; link: string }>(`/admin/brand/pictures/${kind}`, file, setSent);
    setSent(null);
    if (res.ok) setNow(res.data);
    else setError(adminErrorText(messages, res));
  };
  return (
    <Small part={kind} icon={PICTURES} ready={now.id !== draft.brand[kind]} busy={sent !== null} error={error} onClose={onClose} onSubmit={() => onTake({ [kind]: now.id }, { [kind]: now.link })}>
      {now.link ? (
        <div className={styles.plates}>
          {(kind === 'logo' ? ['light'] : kind === 'logoDark' ? ['dark'] : ['light', 'dark']).map((theme) => (
            <span key={theme} data-theme={theme}>
              <img src={now.link ?? ''} alt="" />
            </span>
          ))}
        </div>
      ) : null}
      <Button type="button" variant="secondary" fullWidth data-first="" disabled={sent !== null} onClick={() => box.current?.click()}>
        {sent === null ? t.choose : fill(t.sending, { n: Math.round(sent * 100) })}
      </Button>
      {now.id && sent === null ? <TakeAway onClick={() => setNow({ id: null, link: null })} /> : null}
      <input
        ref={box}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void choose(file);
        }}
      />
    </Small>
  );
}

/** Ready ones that look good in Light and in Dark; the names stand in the language files in the same order. */
const COLORS = [BRAND_COLOR, '#1a73e8', '#6d3fc0', '#d6336c', '#c62828', '#ef7d00', '#2e9e4f', '#1a237e'];
const hexOf = (value: string) => `#${value.trim().toLowerCase().replace(/^#/, '')}`;

function ColorDialog({ draft, onClose, onTake }: Props) {
  const { messages } = usePreferences();
  const t = messages.branding;
  const [value, setValue] = useState(draft.brand.color ?? BRAND_COLOR);
  const color = hexOf(value);
  const problem = colorProblem(color);
  return (
    <Small part="color" ready={!problem && color !== (draft.brand.color ?? BRAND_COLOR)} onClose={onClose} onSubmit={() => onTake({ color: color === BRAND_COLOR ? null : color })}>
      <div className={styles.colors}>
        {COLORS.map((c, i) => (
          <button key={c} type="button" aria-pressed={c === color} onClick={() => setValue(c)}>
            <span style={{ background: c }} aria-hidden="true" />
            {t.colours[i]}
          </button>
        ))}
      </div>
      <div className={styles.own}>
        <input type="color" data-field="" aria-label={t.pick} value={problem === 'NOT_COLOR' ? BRAND_COLOR : color} onChange={(e) => setValue(e.target.value)} />
        <TextField label={t.ownColour} placeholder={t.colourHint} value={value} maxLength={7} autoComplete="off" spellCheck={false} error={problem === 'LIGHT' ? t.tooLight : problem && value.trim().length >= 7 ? t.notColour : undefined} onChange={(e) => setValue(e.target.value)} />
      </div>
    </Small>
  );
}

function EmailDialog({ draft, onClose, onTake }: Props) {
  const { messages } = usePreferences();
  const [value, setValue] = useState(draft.brand.email ?? '');
  const [left, setLeft] = useState(false);
  const email = value.trim().toLowerCase();
  const good = email === '' || isEmail(email);
  return (
    <Small part="email" ready={good && email !== (draft.brand.email ?? '')} onClose={onClose} onSubmit={() => onTake({ email: email || null })}>
      <TextField label={messages.branding.parts.email} type="email" inputMode="email" autoComplete="off" value={value} maxLength={LIMITS.email} error={left && !good ? messages.branding.badEmail : undefined} onBlur={() => setLeft(true)} onChange={(e) => setValue(e.target.value)} />
    </Small>
  );
}

function SocialDialog({ draft, onClose, onTake }: Props) {
  const { messages } = usePreferences();
  const [links, setLinks] = useState<Record<Social, string>>(() => Object.fromEntries(SOCIALS.map((kind) => [kind, draft.brand.social[kind] ?? ''])) as Record<Social, string>);
  const [left, setLeft] = useState<Partial<Record<Social, boolean>>>({});
  // "instagram.com/aangan" is how people write it.
  const full = (kind: Social) => {
    const link = cleanText(links[kind]).replace(/^http:\/\//i, 'https://');
    return link === '' || /^https:\/\//i.test(link) ? link : `https://${link}`;
  };
  const good = (kind: Social) => full(kind) === '' || isSocialLink(kind, full(kind));
  const ready = SOCIALS.every(good) && SOCIALS.some((kind) => full(kind) !== (draft.brand.social[kind] ?? ''));
  return (
    <Small part="social" ready={ready} onClose={onClose} onSubmit={() => onTake({ social: Object.fromEntries(SOCIALS.map((kind) => [kind, full(kind) || null])) as Brand['social'] })}>
      {SOCIALS.map((kind) => (
        <TextField
          key={kind}
          label={SOCIAL_NAME[kind]}
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder={kind === 'linkedin' ? 'linkedin.com/company/...' : `${kind}.com/...`}
          value={links[kind]}
          maxLength={BRAND_LENGTH.link}
          error={left[kind] && !good(kind) ? fill(messages.branding.badLink, { n: SOCIAL_NAME[kind] }) : undefined}
          onBlur={() => setLeft((old) => ({ ...old, [kind]: true }))}
          onChange={(e) => setLinks((old) => ({ ...old, [kind]: e.target.value }))}
        />
      ))}
    </Small>
  );
}

/** The mark of a line: the picture, the colour, or a sign. */
export function PartMark({ part, view, icon }: { part: BrandPart; view: BrandView; icon: string }) {
  if (part === 'color') return <span className={styles.swatch} style={{ background: view.brand.color ?? BRAND_COLOR }} />;
  const link = isPicture(part) ? view.pictures[part] : null;
  if (link) return <img src={link} alt="" />;
  return <Icon path={icon} size={20} strokeWidth={1.9} />;
}
