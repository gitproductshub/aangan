'use client';

import { useState } from 'react';
import { pageSizeFor, pageSizesFor } from '@aangan/validation';
import { api } from '../../lib/api';
import { useMember } from './member-context';

/** Records on one page, for every panel list (V5-35): this member's choice, remembered on the server for all devices. */
export function useRowsPerPage() {
  const member = useMember();
  const saved = pageSizeFor(member.role, member.rowsPerPage);
  // Shown at once; the saved number takes over when the member is asked for again.
  const [chosen, setChosen] = useState<{ rows: number; before: number } | null>(null);
  const rows = chosen && chosen.before === saved ? chosen.rows : saved;
  const setRows = (next: number) => {
    setChosen({ rows: next, before: saved });
    void api('/account/rows-per-page', { method: 'POST', body: { rows: next } }).then((res) => {
      if (res.ok) window.dispatchEvent(new Event('aangan:profile'));
    });
  };
  return { rows, choices: pageSizesFor(member.role), setRows };
}
