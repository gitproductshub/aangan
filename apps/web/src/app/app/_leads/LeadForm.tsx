'use client';

import { isContactPhone, isFullName, LIMITS } from '@aangan/validation';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { OneLine } from '../../../components/OneLine';
import { PhoneField } from '../../../components/PhoneField';
import { usePreferences } from '../../../components/PreferencesProvider';
import { SelectBox } from '../../../components/SelectBox';
import { TextField } from '../../../components/TextField';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { endUnfinished, useUnfinished } from '../../../lib/unfinished';
import { Choices } from '../_admin/Choices';
import help from '../_help/Help.module.css';
import { onlyLooks, useMember } from '../member-context';
import { Ask, Star } from '../_property/Ask';
import property from '../_property/Property.module.css';
import { leadFail, openText } from './lead-types';
import { usePeople, useProjectNames } from './useOnce';

/** Somebody who came to the office or called: written down by the team. Sales keeps his own; owner and manager choose who has them. */
export function LeadForm() {
  const { messages } = usePreferences();
  const { lead: t, book, myTeam } = messages;
  const member = useMember();
  const sales = onlyLooks(member);
  const router = useRouter();
  const toast = useToast();
  const projects = useProjectNames();
  const people = usePeople(!sales);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [chosen, setChosen] = useState('');
  const [to, setTo] = useState('');
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useUnfinished(name !== '' || phone !== '', 'page', { hold: busy });
  // One project: nothing to choose.
  const project = projects?.length === 1 ? (projects[0]?.id ?? '') : chosen;
  const nameGood = isFullName(name);
  const missing = projects?.length === 0 ? t.noProject : !nameGood ? book.nameMissing : !isContactPhone(phone) ? t.phoneMissing : !project ? t.projectMissing : null;
  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await api<{ id: string }>('/builder/leads', { method: 'POST', body: { projectId: project, name, phone, to: to || null } });
    if (!res.ok) {
      setBusy(false);
      setError(leadFail(res.error.code, messages));
      return;
    }
    toast(book.saved);
    await endUnfinished();
    router.replace(`/app/enquiries/${res.data.id}`);
  };
  return (
    <div className={help.form}>
      <div className={help.column}>
        <Ask title={book.q.who} star>
          <TextField label={book.name} value={name} maxLength={LIMITS.fullName} autoComplete="off" onChange={(e) => setName(e.target.value)} onBlur={() => setLeft(true)} error={left && !nameGood ? book.nameMissing : undefined} />
          <PhoneField label={t.phone} value={phone} autoComplete="off" onChange={setPhone} />
        </Ask>
        <Ask title={t.whichProject} star>
          <SelectBox
            label={t.whichProject}
            text={projects?.find((p) => p.id === project)?.name ?? t.choose}
            value={project}
            options={[{ value: '', label: t.choose }, ...(projects ?? []).map((p) => ({ value: p.id, label: p.name ?? messages.project.noName }))]}
            onChange={setChosen}
          />
        </Ask>
      </div>
      <div className={help.column}>
        {sales ? null : (
          <Ask title={t.giveTitle}>
            <Choices
              label={t.giveTitle}
              value={to}
              options={[{ value: '', title: t.nobodyYet, sub: t.nobodySub }, ...(people ?? []).map((p) => ({ value: p.id, title: p.name, sub: [p.role === 'OWNER' ? t.owner : myTeam.roles[p.role], openText(p.open, t)].join(' · ') }))]}
              onChange={setTo}
            />
          </Ask>
        )}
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
          <Button fullWidth disabled={missing !== null || busy} aria-busy={busy} onClick={() => void save()}>
            {book.save}
          </Button>
        </div>
      </div>
    </div>
  );
}
