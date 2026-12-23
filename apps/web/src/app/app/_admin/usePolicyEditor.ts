'use client';

import { useCallback, useState } from 'react';
import { type PolicyDoc, samePolicy } from '@aangan/validation';
import { api } from '../../../lib/api';
import type { PolicyDraft, PolicyEditorView } from './policy-types';
import { useRefresh } from './useRefresh';

/** The live texts and the draft, kept fresh. `texts` = what the editor shows: the draft, or the live text. */
export function usePolicyEditor() {
  const [view, setView] = useState<PolicyEditorView | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const res = await api<PolicyEditorView>('/admin/policy');
    if (res.ok) setView(res.data);
    setFailed(!res.ok);
  }, []);
  useRefresh(load);
  return {
    view,
    failed,
    load,
    texts: view ? (view.draft ?? view.live).texts : null,
    /** Something really differs from the live text. */
    changed: view?.draft ? !samePolicy(view.draft.texts, view.live.texts) : false,
    setDraft: (draft: PolicyDraft | null) => setView((old) => old && { ...old, draft }),
  };
}

let last: PolicyDoc = 'terms';
/** Terms or Privacy: the same one stays open when the admin goes to the preview and back. */
export function useDoc(): [PolicyDoc, (doc: PolicyDoc) => void] {
  const [doc, setDoc] = useState(last);
  return [
    doc,
    (next) => {
      last = next;
      setDoc(next);
    },
  ];
}
