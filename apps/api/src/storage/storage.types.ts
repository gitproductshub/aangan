import type { Readable } from 'node:stream';
import type { KeyCheck } from '../common/key-check.js';

export interface StoredFile {
  /** 206 = only the part that was asked for. */
  status: number;
  type: string;
  bytes: number;
  range: string | undefined;
  body: Readable;
}

/** Where files lie. The app knows only this; a new kind of storage is a new adapter. */
export interface FileStorage {
  checkKeys(): Promise<KeyCheck>;
  put(key: string, body: Buffer | (() => Readable), about: { type: string; bytes: number }): Promise<void>;
  /** null = not there. */
  get(key: string, range?: string): Promise<StoredFile | null>;
  remove(key: string): Promise<void>;
}

/** null = no storage keys in the environment: everything works, only files cannot be added. */
export const FILE_STORAGE = Symbol('FILE_STORAGE');
