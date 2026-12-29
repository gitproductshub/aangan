import type { TicketFileKind } from '@aangan/validation';
import { decryptText, encryptText } from '../common/crypto.js';
import type { Db } from '../database/database.service.js';
import type { FileSize } from '../files/file-links.js';

/** What somebody writes to support stands encrypted: it can hold anything. */
export const sealTicket = (secret: string, text: string): string => encryptText(secret, 'ticket', text);
export const openTicket = (secret: string, sealed: string | null): string | null => (sealed ? decryptText(secret, 'ticket', sealed) : null);

export interface TicketFileLine {
  id: string;
  kind: TicketFileKind;
  url: string;
  /** Of a photo. */
  small: string | null;
}
/** Opened through the API only, with the login of who may see the ticket. */
export const ticketFile = (base: string, { id, kind }: { id: string; kind: string }): TicketFileLine => {
  const url = (size: FileSize) => `/api/v1/${base}/files/${id}/${size}`;
  return kind === 'PHOTO' ? { id, kind, url: url('big'), small: url('small') } : { id, kind: 'PDF', url: url('file'), small: null };
};

/** Somebody who has no account: from the website, or written down by hand after a call. */
export interface TicketContact {
  name: string;
  phone?: string;
  email?: string;
}
export const openContact = (secret: string, sealed: string | null): TicketContact | null => {
  const text = openTicket(secret, sealed);
  return text === null ? null : (JSON.parse(text) as TicketContact);
};

/** A duplicate goes on in another ticket: that one, else itself. */
export const standsIn = async (db: Db, id: string): Promise<string> => (await db.ticket.findUnique({ where: { id }, select: { mergedIntoId: true } }))?.mergedIntoId ?? id;
