import { FILE_RULES } from '@aangan/validation';
import { useState } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { smallPhoto } from '../../../lib/shrink';
import { upload } from '../../../lib/upload';
import { fileText } from '../_property/property-errors';
import { diaryWrong } from './diary-types';

/** Sends chosen photos or PDFs one after the other. `each`: what to do with one that arrived. */
export function useSend(load: () => Promise<void>) {
  const { messages } = usePreferences();
  const [going, setGoing] = useState<{ at: number; of: number } | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const send = async (path: string, kind: 'PHOTO' | 'PDF', chosen: FileList | null, room: number, each?: (id: string, file: File) => Promise<void>) => {
    const files = [...(chosen ?? [])].slice(0, room);
    if (files.length === 0) return;
    setWrong((chosen?.length ?? 0) > room ? messages.diary.wrong.FULL : null);
    for (const [i, file] of files.entries()) {
      setGoing({ at: i + 1, of: files.length });
      const body = kind === 'PHOTO' ? await smallPhoto(file) : file;
      const res = body.size > FILE_RULES[kind].bytes ? { ok: false as const, error: { code: 'FILE_TOO_BIG' } } : await upload<{ id: string }>(`/broker/diary/${path}`, body, () => undefined);
      if (res.ok) await each?.(res.data.id, file);
      else {
        const { code } = res.error;
        setWrong(code?.startsWith('DIARY_') ? diaryWrong(code, messages.diary.wrong) : fileText(code, messages));
        break;
      }
      await load();
    }
    setGoing(null);
  };
  return { send, going, wrong };
}
