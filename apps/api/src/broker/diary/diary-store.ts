import { encryptFile } from '../../common/crypto.js';
import { diaryKey, type FileSize } from '../../files/file-links.js';
import type { FileStorage } from '../../storage/storage.types.js';

/** Into the storage, encrypted first: there is no other way in for a file of a diary. */
export async function storeSealed(storage: FileStorage, secret: string, id: string, parts: [FileSize, Buffer][]): Promise<void> {
  for (const [size, plain] of parts) {
    const sealed = encryptFile(secret, `${id}/${size}`, plain);
    await storage.put(diaryKey(id, size), sealed, { type: 'application/octet-stream', bytes: sealed.length });
  }
}
