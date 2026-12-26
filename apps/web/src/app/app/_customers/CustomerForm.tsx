'use client';

import { isContactPhone, isFullName, isRupees, LIMITS, type ListingPurpose, purposeFits, searchMore } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { OneLine } from '../../../components/OneLine';
import { OptionGroup } from '../../../components/OptionGroup';
import { PhoneField } from '../../../components/PhoneField';
import { usePreferences } from '../../../components/PreferencesProvider';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { priceText, rupees } from '../../../lib/money';
import { goBack } from '../../../lib/page-before';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import { moreAnswers } from '../_find/find-types';
import { useLists } from '../_find/useLists';
import help from '../_help/Help.module.css';
import { Ask, Star } from '../_property/Ask';
import { NumberField, Pick } from '../_property/fields';
import property from '../_property/Property.module.css';
import { nameIn, typeIcon } from '../_property/property-types';
import { bookWrong, type CustomerFull, type CustomerInput } from './customer-types';

const NEW: CustomerInput = { name: '', phone: null, purpose: 'SELL', typeId: null, areaText: null, bhk: null, max: null };
const inputOf = ({ name, phone, purpose, typeId, areaText, bhk, max }: CustomerInput): CustomerInput => ({ name, phone, purpose, typeId, areaText, bhk, max });

/** Write a customer down, or change one: a name is enough, everything else can come later. */
export function CustomerForm({ customer }: { customer?: CustomerFull }) {
  const { messages, locale } = usePreferences();
  const t = messages.book;
  const router = useRouter();
  const toast = useToast();
  const [input, setInput] = useState<CustomerInput>(() => (customer ? inputOf(customer) : NEW));
  const [dirty, setDirty] = useState(false);
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { types } = useLists(null, null);
  useUnfinished(dirty, 'page', { hold: busy });
  const set = (next: Partial<CustomerInput>) => {
    setDirty(true);
    setError(null);
    setInput((now) => ({ ...now, ...next }));
  };
  const rent = input.purpose === 'RENT';
  const { name, phone, max } = input;
  const nameGood = isFullName(name);
  const missing = !nameGood ? t.nameMissing : phone && !isContactPhone(phone) ? t.phoneWrong : max !== null && !isRupees(max) ? t.maxWrong : null;
  const fits = types.filter((type) => purposeFits(input.purpose, type.form ?? 'OTHER'));
  const roomsOf = (typeId: string | null) => searchMore({ form: types.find((type) => type.id === typeId)?.form ?? null, purpose: input.purpose }).includes('bhk');

  const save = async () => {
    setBusy(true);
    setError(null);
    const body = { ...input, phone: phone || null, areaText: input.areaText?.trim() || null };
    const res = await api<{ id: string; known: boolean }>(customer ? `/broker/customers/${customer.id}` : '/broker/customers', { method: 'POST', body });
    if (!res.ok) {
      setBusy(false);
      setError(bookWrong(res.error.code, t.wrong));
      return;
    }
    toast(!customer && res.data.known ? t.known : t.saved);
    await endUnfinished();
    if (customer) goBack(`/app/customers/${customer.id}/edit`, router.replace);
    else router.replace(`/app/customers/${res.data.id}`);
  };

  return (
    <div className={help.form}>
      <div className={help.column}>
        <Ask title={t.q.who} star>
          <TextField label={t.name} value={name} maxLength={LIMITS.fullName} autoComplete="off" onChange={(e) => set({ name: e.target.value })} onBlur={() => setLeft(true)} error={left && !nameGood ? t.nameMissing : undefined} />
          <PhoneField label={t.phone} value={phone ?? ''} autoComplete="off" onChange={(digits) => set({ phone: digits || null })} />
        </Ask>
        <Ask title={t.q.purpose} star>
          <OptionGroup
            label={t.q.purpose}
            options={[
              { value: 'SELL', label: t.buy },
              { value: 'RENT', label: t.rent },
            ]}
            value={input.purpose}
            onChange={(purpose: ListingPurpose) => {
              const now = types.find((type) => type.id === input.typeId);
              set({ purpose, ...(now && !purposeFits(purpose, now.form ?? 'OTHER') ? { typeId: null } : {}) });
            }}
          />
        </Ask>
        <Ask title={t.q.place}>
          <TextField label={t.area} value={input.areaText ?? ''} maxLength={LIMITS.city} autoComplete="off" placeholder={t.areaPh} onChange={(e) => set({ areaText: e.target.value || null })} />
          <NumberField label={rent ? t.maxRent : t.max} prefix="₹" digits={10} value={max} onChange={(n) => set({ max: n })} help={max ? (rent ? rupees(max) : priceText(max, messages.money)) : undefined} error={max !== null && !isRupees(max) ? t.maxWrong : undefined} />
        </Ask>
      </div>
      <div className={help.column}>
        <Ask title={t.q.what}>
          <div role="group" aria-label={t.q.what} className={property.types}>
            {fits.map((type) => (
              <button
                key={type.id}
                type="button"
                aria-pressed={type.id === input.typeId}
                className={`${property.type} ${help.kind}`}
                onClick={() => set(type.id === input.typeId ? { typeId: null } : { typeId: type.id, ...(roomsOf(type.id) ? {} : { bhk: null }) })}
              >
                <span className={property.typeMark}>
                  <Icon path={typeIcon(type.id, type.form)} size={24} strokeWidth={1.7} />
                </span>
                {nameIn(type, locale)}
              </button>
            ))}
          </div>
          {roomsOf(input.typeId) ? <Pick label={messages.property.fields.bhk} options={moreAnswers(messages).bhk.map(([value, label]) => ({ value: value as number, label }))} value={input.bhk} onChange={(bhk) => set({ bhk })} /> : null}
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
          <Button fullWidth disabled={missing !== null || busy || (customer !== undefined && !dirty)} aria-busy={busy} onClick={() => void save()}>
            {t.save}
          </Button>
        </div>
      </div>
    </div>
  );
}
