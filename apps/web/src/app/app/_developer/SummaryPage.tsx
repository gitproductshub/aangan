'use client';

import { isDiaryText, isIndianMobile, LIMITS } from '@aangan/validation';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { LoadFailed } from '../../../components/LoadFailed';
import { PhoneField } from '../../../components/PhoneField';
import { usePreferences } from '../../../components/PreferencesProvider';
import type { LookedProject } from '../../../components/project/project-look';
import { SelectBox } from '../../../components/SelectBox';
import { SkeletonList } from '../../../components/Skeleton';
import { TextArea } from '../../../components/TextArea';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';
import find from '../_find/Find.module.css';
import help from '../_help/Help.module.css';
import { Ask } from '../_property/Ask';
import { PickMany } from '../_property/fields';
import property from '../_property/Property.module.css';
import type { LandLine } from './land-types';
import { SummarySheet } from './SummarySheet';

type Live = LookedProject & { company: { name: string } };
const PARTS = ['MASTER', 'LAND', 'WORDS', 'PHONE'] as const;
type SummaryPart = (typeof PARTS)[number];

/** All lands of his own: 50 come on a page (Phase 7.2). */
async function allLands(): Promise<LandLine[]> {
  const found: LandLine[] = [];
  for (let cursor = ''; ; ) {
    const res = await api<{ items: LandLine[]; nextCursor: string | null }>(`/developer/lands?limit=50${cursor}`);
    if (!res.ok) return found;
    found.push(...res.data.items);
    if (!res.data.nextCursor) return found;
    cursor = `&cursor=${encodeURIComponent(res.data.nextCursor)}`;
  }
}

/**
 * The summary of one project as a PDF for an investor (P3 Investor; Phase 7.7): what everybody sees on the website, and beside it only what the developer
 * ticks here. Nothing of it is kept; his money and the papers of the locker have no way into it.
 */
export function SummaryPage({ id }: { id: string }) {
  const { messages } = usePreferences();
  const t = messages.summary;
  const [project, setProject] = useState<Live | null>(null);
  const [lands, setLands] = useState<LandLine[]>([]);
  const [phone, setPhone] = useState('');
  const [failed, setFailed] = useState<'gone' | 'load' | null>(null);
  const [parts, setParts] = useState<SummaryPart[]>([]);
  const [landId, setLandId] = useState('');
  const [words, setWords] = useState('');
  const load = useCallback(async () => {
    const [res, all] = await Promise.all([api<Live>(`/site/projects/${id}`), allLands()]);
    setFailed(res.ok ? null : res.status === 404 || res.status === 400 ? 'gone' : 'load');
    if (!res.ok) return;
    setProject(res.data);
    setLands(all);
  }, [id]);
  useRefresh(load);
  if (failed === 'gone')
    return (
      <EmptyState
        title={t.notLive}
        sub={t.notLiveSub}
        action={
          <Link href={`/app/projects/${id}`} className={find.goFind}>
            {messages.locker.ask.see}
          </Link>
        }
      />
    );
  if (!project) return failed ? <LoadFailed onRetry={() => void load()} /> : <SkeletonList rows={4} label={messages.common.loading} />;
  const master = project.files.filter((f) => f.kind === 'MASTER');
  const can = PARTS.filter((p) => (p === 'MASTER' ? master.length > 0 : p === 'LAND' ? lands.length > 0 : true));
  const on = (part: SummaryPart) => can.includes(part) && parts.includes(part);
  const land = on('LAND') ? (lands.find((l) => l.id === landId) ?? lands[0]) : undefined;
  const sheet = <SummarySheet project={project} company={project.company.name} master={on('MASTER') ? master : []} land={land} words={on('WORDS') && isDiaryText(words) ? words : null} phone={on('PHONE') && isIndianMobile(phone) ? `+91 ${phone}` : null} />;
  return (
    <div className={help.papers}>
      <div className={help.column}>
        <Ask title={t.what}>
          <p className={property.nowText}>{t.whatSub}</p>
          <PickMany bare label={t.what} options={can.map((value) => ({ value, label: t.parts[value] }))} value={parts.filter((p) => can.includes(p))} onChange={setParts} />
          {land && lands.length > 1 ? <SelectBox label={t.pick} text={land.name} value={land.id} options={lands.map((l) => ({ value: l.id, label: l.name }))} onChange={setLandId} /> : null}
          {on('WORDS') ? <TextArea label={t.words} rows={4} value={words} maxLength={LIMITS.diaryText} autoComplete="off" placeholder={t.wordsPh} onChange={(e) => setWords(e.target.value)} /> : null}
          {on('PHONE') ? <PhoneField label={t.phone} value={phone} onChange={setPhone} /> : null}
          <p className={help.quiet}>{t.safe}</p>
        </Ask>
      </div>
      <div className={help.column}>
        <section className={`${property.card} ${property.part}`}>
          <h3 className={property.partTitle}>{t.preview}</h3>
          <div className={help.sheet}>{sheet}</div>
          <Button fullWidth className={help.print} onClick={() => window.print()}>
            {t.print}
          </Button>
        </section>
        <p className={help.quiet}>{t.hint}</p>
      </div>
      {/* The same sheet beside the app: the only thing a printer gets (Help.module.css). */}
      {typeof document === 'undefined' ? null : createPortal(<div className={help.printed}>{sheet}</div>, document.body)}
    </div>
  );
}
