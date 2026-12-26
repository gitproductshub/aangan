'use client';

import { isContactName, isContactPhone, isDiaryText, LIMITS, listingAnswerOk, type ListingPurpose, purposeFits, searchMore, unitsOf } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon, ICON } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { PhoneField } from '../../../components/PhoneField';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextArea } from '../../../components/TextArea';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { goBack } from '../../../lib/page-before';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import deals from '../_deals/Deals.module.css';
import { moreAnswers } from '../_find/find-types';
import { useLists } from '../_find/useLists';
import help from '../_help/Help.module.css';
import { Ask, Star } from '../_property/Ask';
import { NumberField, Pick } from '../_property/fields';
import property from '../_property/Property.module.css';
import { priceOf } from '../_property/property-types';
import { TypeCards } from '../_property/TypeCards';
import styles from './Diary.module.css';
import { type ContactFull, type ContactLine, diaryWrong, phoneText, type PrivateFull } from './diary-types';
import { NotThere } from './NotThere';
import { useOne } from './useDiary';

type Draft = Pick<PrivateFull, 'purpose' | 'place' | 'price' | 'size' | 'unit' | 'bhk'> & { typeId: string | null; address: string; note: string; contactId: string | null; name: string; phone: string };
const NEW: Draft = { purpose: 'SELL', typeId: null, place: '', address: '', price: null, size: null, unit: null, bhk: null, note: '', contactId: null, name: '', phone: '' };
const whose = (owner: ContactLine | null) => ({ contactId: owner?.id ?? null, name: owner?.name ?? '', phone: owner?.phone ?? '' });
const draftOf = ({ purpose, typeId, place, address, price, size, unit, bhk, note, owner }: PrivateFull): Draft => ({ purpose, typeId, place, address: address ?? '', price, size, unit, bhk, note: note ?? '', ...whose(owner) });

export function EditPrivate({ id }: { id: string }) {
  const { one, failed, load } = useOne<PrivateFull>(`property/${id}`);
  // Read once: a form that is being filled in never changes by itself.
  useEffect(() => void load(), [load]);
  return one ? <PrivateForm was={one} /> : <NotThere failed={failed} back="/app/diary/property" onRetry={() => void load()} />;
}
/** Started from the page of a contact: whose it is stands there already. */
export function AddPrivateOf({ contactId }: { contactId: string }) {
  const { one, failed, load } = useOne<ContactFull>(`contacts/${contactId}`);
  useEffect(() => void load(), [load]);
  return one ? <PrivateForm of={one} /> : <NotThere failed={failed} back="/app/diary/contacts" onRetry={() => void load()} />;
}

/** Keep a property for himself, or change it: the kind and the part of town are enough. */
export function PrivateForm({ was, of }: { was?: PrivateFull; of?: ContactLine }) {
  const { messages } = usePreferences();
  const t = messages.diary;
  const p = messages.property;
  const router = useRouter();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(() => (was ? draftOf(was) : of ? { ...NEW, ...whose(of) } : NEW));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { types } = useLists(null, null);
  useUnfinished(dirty, 'page', { hold: busy });
  const set = (next: Partial<Draft>) => {
    setDirty(true);
    setError(null);
    setDraft((now) => ({ ...now, ...next }));
  };
  const { purpose, typeId, place, price, size, unit, bhk, contactId, name, phone } = draft;
  const form = types.find((type) => type.id === typeId)?.form ?? null;
  const units = unitsOf(form);
  const hasRooms = (kind: string | null) => searchMore({ form: types.find((type) => type.id === kind)?.form ?? null, purpose }).includes('bhk');
  const priceGood = price === null || listingAnswerOk('price', price);
  const sizeGood = size === null || (listingAnswerOk('size', size) && unit !== null);
  const missing = !typeId
    ? t.typeMissing
    : place.trim().length < 2
      ? t.placeMissing
      : !priceGood
        ? t.priceWrong
        : !sizeGood
          ? t.sizeWrong
          : contactId
            ? null
            : phone && !isContactPhone(phone)
              ? t.phoneWrong
              : phone && !isContactName(name)
                ? t.ownerMissing
                : null;

  const save = async () => {
    setBusy(true);
    setError(null);
    const owner = !contactId && isContactName(name) ? { name, phone: phone || null } : null;
    const body = { purpose, typeId, place, address: draft.address.trim() || null, price, size, unit: size === null ? null : unit, bhk, note: isDiaryText(draft.note) ? draft.note : null, contactId, owner };
    const res = await api<{ id: string }>(was ? `/broker/diary/property/${was.id}` : '/broker/diary/property', { method: 'POST', body });
    if (!res.ok) {
      setBusy(false);
      setError(diaryWrong(res.error.code, t.wrong));
      return;
    }
    toast(messages.book.saved);
    await endUnfinished();
    if (was) goBack(`/app/diary/property/${was.id}/edit`, router.replace);
    else router.replace(`/app/diary/property/${res.data.id}`);
  };

  return (
    <div className={help.form}>
      <div className={help.column}>
        <Ask title={t.q.what} star>
          <TypeCards
            purpose={purpose}
            onPurpose={(next: ListingPurpose) => {
              const now = types.find((type) => type.id === typeId);
              set({ purpose: next, ...(now && !purposeFits(next, now.form ?? 'OTHER') ? { typeId: null } : {}) });
            }}
            types={types.length > 0 ? types : null}
            value={typeId}
            onPick={(type) => set({ typeId: type.id, ...(hasRooms(type.id) ? {} : { bhk: null }), ...(unit && !unitsOf(type.form).includes(unit) ? { unit: null } : {}) })}
          />
          {hasRooms(typeId) ? <Pick label={p.fields.bhk} options={moreAnswers(messages).bhk.map(([value, label]) => ({ value: value as number, label }))} value={bhk} onChange={(next) => set({ bhk: next })} /> : null}
        </Ask>
      </div>
      <div className={help.column}>
        <Ask title={t.q.where} star>
          <TextField label={t.place} value={place} maxLength={LIMITS.city} autoComplete="off" placeholder={t.placePh} onChange={(e) => set({ place: e.target.value })} />
          <TextField label={t.address} value={draft.address} maxLength={LIMITS.address} autoComplete="off" placeholder={t.addressPh} onChange={(e) => set({ address: e.target.value })} />
        </Ask>
        <Ask title={t.q.price}>
          <NumberField label={purpose === 'RENT' ? t.rentPrice : t.price} prefix="₹" digits={10} value={price} onChange={(next) => set({ price: next })} help={price && priceGood ? priceOf({ price, purpose }, messages) : undefined} error={priceGood ? undefined : t.priceWrong} />
          <div className={property.sizeRow}>
            <NumberField label={t.size} value={size} decimals digits={8} onChange={(next) => set({ size: next, ...(next !== null && !unit ? { unit: units[0] ?? null } : {}) })} error={sizeGood ? undefined : t.sizeWrong} />
            <SelectBox
              label={p.unit}
              className={`${property.unit} ${styles.unit}`}
              text={p.units[unit ?? units[0] ?? 'SQFT']}
              value={unit ?? units[0] ?? 'SQFT'}
              options={units.map((u) => ({ value: u, label: p.units[u] }))}
              onChange={(v) => set({ unit: units.find((u) => u === v) ?? null })}
            />
          </div>
        </Ask>
        <Ask title={t.q.owner}>
          {contactId ? (
            <p className={deals.tied}>
              <span>
                <b>{name}</b>
                {phone ? ` ${phoneText(phone)}` : ''}
              </span>
              <button type="button" onClick={() => set(whose(null))}>
                <Icon path={ICON.close} size={15} />
                {t.notContact}
              </button>
            </p>
          ) : (
            <>
              <TextField label={t.ownerName} value={name} maxLength={LIMITS.fullName} autoComplete="off" onChange={(e) => set({ name: e.target.value })} />
              <FromContacts name={name} onChoose={(c) => set(whose(c))} />
              <PhoneField label={t.ownerPhone} value={phone} autoComplete="off" onChange={(next) => set({ phone: next })} />
            </>
          )}
        </Ask>
        <Ask title={t.q.note}>
          <TextArea label={t.note} rows={3} value={draft.note} placeholder={t.propertyNotePh} maxLength={LIMITS.diaryText} autoComplete="off" onChange={(e) => set({ note: e.target.value })} />
        </Ask>
        <div className={`${property.card} ${property.foot}`}>
          {error ? (
            <OneLine className={property.wrongLine} role="alert">
              {error}
            </OneLine>
          ) : null}
          {missing ? (
            <OneLine className={property.leftLine} role="status">
              <Star /> {missing}
            </OneLine>
          ) : null}
          <Button fullWidth disabled={missing !== null || busy || (was !== undefined && !dirty)} aria-busy={busy} onClick={() => void save()}>
            {t.save}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** While the name is typed: his own contacts with this name, one tap is enough. */
function FromContacts({ name, onChoose }: { name: string; onChoose: (contact: ContactLine) => void }) {
  const { messages } = usePreferences();
  const t = messages.diary;
  const [found, setFound] = useState<ContactLine[]>([]);
  const q = name.trim();
  useEffect(() => {
    setFound([]);
    if (q.length < 2) return;
    let old = false;
    const id = window.setTimeout(() => {
      void api<{ items: ContactLine[] }>(`/broker/diary/contacts?${new URLSearchParams({ q, limit: '10' })}`).then((res) => {
        if (res.ok && !old) setFound(res.data.items.slice(0, 3));
      });
    }, 300);
    return () => {
      old = true;
      window.clearTimeout(id);
    };
  }, [q]);
  if (found.length === 0) return null;
  return (
    <div role="group" aria-label={t.fromContacts} className={deals.found}>
      <p>{t.fromContacts}</p>
      {found.map((c) => (
        <button key={c.id} type="button" onClick={() => onChoose(c)}>
          <b>{c.name}</b>
          <small>{c.phone ? phoneText(c.phone) : messages.book.noPhone}</small>
        </button>
      ))}
    </div>
  );
}
