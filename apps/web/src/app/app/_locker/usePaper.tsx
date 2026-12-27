import { type ReactNode, useCallback, useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { api } from '../../../lib/api';
import { PhotoCard } from '../_property/PhotoCard';
import { lockerWrong, type PaperFile } from './locker-types';

/** Opens one paper: the server gives a link that works for some minutes, in this login. A photo comes in the middle of the screen, a PDF in its own tab. */
export function usePaper(): { open: (file: PaperFile) => Promise<void>; card: ReactNode } {
  const { messages } = usePreferences();
  const toast = useToast();
  const [photo, setPhoto] = useState<{ id: string; url: string } | null>(null);
  const close = useCallback(() => setPhoto(null), []);
  const open = async (file: PaperFile) => {
    // The tab has to be opened by the tap itself: later the browser would block it.
    const tab = file.kind === 'PDF' ? window.open('', '_blank') : null;
    const res = await api<{ url: string }>(`/locker/files/${file.id}/link`);
    if (!res.ok) {
      tab?.close();
      return toast(lockerWrong(res.error.code, messages));
    }
    if (file.kind === 'PHOTO') setPhoto({ id: file.id, url: res.data.url });
    else if (tab) tab.location.replace(res.data.url);
    else window.location.assign(res.data.url);
  };
  const { zoomIn, zoomOut } = messages.site.one;
  return { open, card: photo ? <PhotoCard photos={[{ ...photo, width: null, height: null }]} at={0} onAt={() => undefined} onClose={close} zoom={{ more: zoomIn, less: zoomOut }} /> : null };
}
