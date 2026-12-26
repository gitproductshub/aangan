'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { Button } from '../../../components/Button';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { useRefresh } from '../_admin/useRefresh';
import { bookWrong } from './customer-types';
import styles from './Customers.module.css';

/** Who asked on Aangan goes into the broker's own list with one tap; there he gets reminders and visits. */
export function KeepCustomer({ enquiryId }: { enquiryId: string }) {
  const t = usePreferences().messages.book;
  const router = useRouter();
  const toast = useToast();
  const [customer, setCustomer] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const res = await api<{ id: string | null }>(`/broker/customers/of-enquiry/${enquiryId}`);
    if (res.ok) setCustomer(res.data.id);
  }, [enquiryId]);
  useRefresh(load);
  if (customer === undefined) return null;
  if (customer)
    return (
      <Link href={`/app/customers/${customer}`} className={styles.kept}>
        {t.openMine}
      </Link>
    );
  const keep = async () => {
    setBusy(true);
    const res = await api<{ id: string; known: boolean }>('/broker/customers/from-enquiry', { method: 'POST', body: { enquiryId } });
    setBusy(false);
    if (!res.ok) return toast(bookWrong(res.error.code, t.wrong));
    toast(res.data.known ? t.known : t.kept);
    router.push(`/app/customers/${res.data.id}`);
  };
  return (
    <Button fullWidth variant="secondary" className={styles.keep} disabled={busy} aria-busy={busy} onClick={() => void keep()}>
      {t.keep}
    </Button>
  );
}
