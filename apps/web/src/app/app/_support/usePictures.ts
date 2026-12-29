import { LIMITS } from '@aangan/validation';
import { useEffect, useRef, useState } from 'react';
import { smallPhoto } from '../../../lib/shrink';
import { upload } from '../../../lib/upload';

export interface NewPicture {
  key: string;
  file: Blob;
  url: string;
}

/** The pictures that go with one message: made small on the phone, shown before they are sent, sent after the words. */
export function usePictures(/** The inbox of support sends them to '/tickets'. */ to = '/my-tickets') {
  const [pictures, setPictures] = useState<NewPicture[]>([]);
  const made = useRef<string[]>([]);
  useEffect(() => () => made.current.forEach((url) => URL.revokeObjectURL(url)), []);
  const add = async (files: FileList | null) => {
    const chosen = [...(files ?? [])].filter((f) => f.type.startsWith('image/')).slice(0, LIMITS.ticketFiles - pictures.length);
    const next = await Promise.all(
      chosen.map(async (f) => {
        const file = await smallPhoto(f);
        const url = URL.createObjectURL(file);
        made.current.push(url);
        return { key: url, file, url };
      }),
    );
    setPictures((now) => [...now, ...next].slice(0, LIMITS.ticketFiles));
  };
  return {
    pictures,
    add,
    remove: (key: string) => setPictures((now) => now.filter((p) => p.key !== key)),
    clear: () => setPictures([]),
    /** true = all of them went out. */
    send: async (ticketId: string, messageId: string): Promise<boolean> => {
      let all = true;
      for (const { file } of pictures) all = (await upload(`${to}/${ticketId}/messages/${messageId}/files?kind=PHOTO`, file, () => undefined)).ok && all;
      return all;
    },
  };
}
