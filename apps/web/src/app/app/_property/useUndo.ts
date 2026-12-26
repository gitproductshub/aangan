import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { REFRESH_EVENT } from '../../../lib/live';
import { fileText, failText } from './property-errors';
import type { KeptFile } from './property-types';

/** "Deleted" with "Undo" (Common p4; Phase 3.10): the property comes back as it was, on every open screen. */
export function useRemoved(): (id: string, undo: boolean) => void {
  const { messages } = usePreferences();
  const toast = useToast();
  return (id, undo) => {
    const back = async () => {
      const res = await api(`/my-listings/${id}/restore`, { method: 'POST', body: {} });
      toast(res.ok ? messages.common.undone : failText(res.error.code, messages));
      window.dispatchEvent(new Event(REFRESH_EVENT));
    };
    toast(messages.property.removed, undo ? () => void back() : undefined);
  };
}

/** The same for one photo, the video or a PDF. */
export function useFileRemoved<Kind extends string>(restore: (file: KeptFile<Kind>, at: number) => Promise<string | null>): (file: KeptFile<Kind>, at: number) => void {
  const { messages } = usePreferences();
  const toast = useToast();
  return (file, at) => toast(messages.property.removed, () => void restore(file, at).then((wrong) => toast(wrong ? fileText(wrong, messages) : messages.common.undone)));
}
