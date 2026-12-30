import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { writeAudit } from '../audit/audit.js';
import { AuthError } from '../auth/auth.errors.js';
import type { AuthMember } from '../auth/auth.service.js';
import { openWords } from '../broker/broker-book.js';
import { openDetails } from '../broker/diary/diary-shapes.js';
import { decryptText } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { openTicket } from '../tickets/ticket-shapes.js';

const DAY_MS = 86_400_000;
/** Super Admin made it ready: it can be downloaded for so long. */
const DATA_DAYS = 7;
/** Of each kind; nobody has more. */
const MOST = 5000;
const NAME = { select: { nameEn: true } } as const;

type Value = string | number | boolean | null;
export interface DataSection {
  /** What it is; the website has the words in the member's language. */
  what: string;
  rows: Record<string, Value>[];
}

/**
 * "Download my data" (Common p3, V3-2; Phase 10.7). Super Admin only says that it is ready; the member downloads it himself, logged in. It is read as
 * the member, so nobody at Aangan sees it, and nothing in it belongs to somebody else: no name or number of the other side.
 */
@Injectable()
export class MyDataService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async download(member: AuthMember): Promise<{ sections: DataSection[] }> {
    const sections = await this.database.run({ kind: 'member', userId: member.userId, role: member.role }, async (db) => {
      if (!(await dataReady(db, member.userId))) throw new AuthError('DATA_NOT_READY', HttpStatus.CONFLICT);
      const found = await this.sections(db, member);
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'account.data_download', entityType: 'user', entityId: member.userId });
      return found;
    });
    return { sections: sections.filter((s) => s.rows.length > 0) };
  }

  private async sections(db: Db, { userId }: AuthMember): Promise<DataSection[]> {
    const secret = this.config.hashSecret;
    const open = (purpose: string, sealed: string | null) => (sealed ? decryptText(secret, purpose, sealed) : null);
    const book = (sealed: string | null) => openWords(secret, sealed);
    const at = (d: Date | null) => d?.toISOString() ?? null;
    const n = (v: bigint | { toString(): string } | null) => (v === null ? null : Number(v));
    const mine = { orderBy: { id: 'asc' }, take: MOST } as const;
    const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { fullName: true, email: true, phoneEncrypted: true, city: true, role: true, createdAt: true, demoEndsAt: true } });
    const consents = await db.consent.findMany({ where: { userId }, ...mine });
    const devices = await db.device.findMany({ where: { userId }, ...mine });
    const listings = await db.listing.findMany({ where: { ownerId: userId, deletedAt: null }, ...mine, include: { type: NAME, city: NAME, area: NAME } });
    const asked = await db.enquiry.findMany({ where: { fromId: userId }, ...mine });
    const got = await db.enquiry.findMany({ where: { toId: userId }, ...mine });
    const requirements = await db.requirement.findMany({ where: { userId }, ...mine, include: { type: NAME, area: NAME } });
    const agreements = await db.agreement.findMany({ where: { OR: [{ fromId: userId }, { toId: userId }] }, ...mine });
    const tickets = await db.ticket.findMany({ where: { userId }, ...mine });
    const said = await db.ticketMessage.findMany({ where: { ticket: { userId }, fromId: userId, internal: false, wordsEncrypted: { not: null } }, ...mine, include: { ticket: { select: { number: true } } } });
    const customers = await db.brokerCustomer.findMany({ where: { brokerId: userId, deletedAt: null }, ...mine });
    const contacts = await db.brokerContact.findMany({ where: { brokerId: userId, deletedAt: null }, ...mine });
    const kept = await db.brokerProperty.findMany({ where: { brokerId: userId, deletedAt: null }, ...mine, include: { type: NAME } });
    const notes = await db.brokerNote.findMany({ where: { brokerId: userId, deletedAt: null }, ...mine });
    const deals = await db.brokerDeal.findMany({ where: { brokerId: userId, deletedAt: null }, ...mine });
    const shop = await db.vendorShop.findUnique({ where: { userId }, include: { services: { where: { deletedAt: null }, ...mine } } });
    const company = await db.company.findUnique({ where: { ownerId: userId }, include: { projects: { where: { deletedAt: null }, ...mine } } });
    const leads = company ? await db.projectLead.findMany({ where: { companyId: company.id }, ...mine }) : [];
    return [
      { what: 'account', rows: [{ name: user.fullName, email: user.email, phone: open('phone', user.phoneEncrypted), city: user.city, role: user.role, since: at(user.createdAt), demoUntil: at(user.demoEndsAt) }] },
      { what: 'consents', rows: consents.map((c) => ({ document: c.document, version: c.version, on: at(c.acceptedAt) })) },
      { what: 'devices', rows: devices.map((d) => ({ name: d.label, since: at(d.firstSeenAt), last: at(d.lastSeenAt) })) },
      {
        what: 'properties',
        rows: listings.map((l) => ({
          purpose: l.purpose, type: l.type?.nameEn ?? null, city: l.city?.nameEn ?? null, area: l.area?.nameEn ?? l.areaText, address: open('listing-address', l.addressEncrypted),
          size: l.size === null ? null : `${Number(l.size)} ${l.unit ?? ''}`.trim(), price: n(l.price), words: l.description, status: l.status, on: at(l.createdAt),
        })),
      },
      { what: 'asked', rows: asked.map((e) => ({ status: e.status, words: open('enquiry-words', e.wordsEncrypted), visit: at(e.visitAt), on: at(e.createdAt) })) },
      { what: 'got', rows: got.map((e) => ({ status: e.status, note: open('enquiry-note', e.noteEncrypted), visit: at(e.visitAt), on: at(e.createdAt) })) },
      { what: 'requirements', rows: requirements.map((r) => ({ purpose: r.purpose, type: r.type.nameEn, area: r.area?.nameEn ?? null, min: n(r.min), max: n(r.max), note: r.note, on: at(r.createdAt) })) },
      { what: 'agreements', rows: agreements.map((a) => ({ number: a.number, kind: a.kind, status: a.status, on: at(a.createdAt), until: at(a.validUntil), ended: at(a.endedAt) })) },
      { what: 'tickets', rows: tickets.map((t) => ({ number: t.number, kind: t.category, status: t.status, on: at(t.createdAt) })) },
      { what: 'said', rows: said.map((m) => ({ number: m.ticket.number, words: openTicket(secret, m.wordsEncrypted), on: at(m.createdAt) })) },
      { what: 'customers', rows: customers.map((c) => ({ name: book(c.nameEncrypted), phone: book(c.phoneEncrypted), purpose: c.purpose, area: c.areaText, max: n(c.max), status: c.status, on: at(c.createdAt) })) },
      { what: 'contacts', rows: contacts.map((c) => ({ name: book(c.nameEncrypted), phone: book(c.phoneEncrypted), kind: c.kind, on: at(c.createdAt) })) },
      { what: 'diary', rows: kept.map((p) => ({ purpose: p.purpose, type: p.type.nameEn, ...diaryOf(secret, p.detailsEncrypted), on: at(p.createdAt) })) },
      { what: 'notes', rows: notes.map((x) => ({ words: book(x.textEncrypted), remind: at(x.remindAt), on: at(x.createdAt) })) },
      { what: 'deals', rows: deals.map((d) => ({ kind: d.kind, name: book(d.nameEncrypted), place: book(d.placeEncrypted), price: n(d.amount), fee: n(d.feeTotal), received: n(d.received), status: d.stage, note: book(d.noteEncrypted), on: at(d.createdAt) })) },
      { what: 'shop', rows: shop?.name ? [{ name: shop.name, address: shop.address, on: at(shop.createdAt) }] : [] },
      { what: 'services', rows: (shop?.services ?? []).map((s) => ({ name: s.name, words: s.about, price: s.rate, on: at(s.createdAt) })) },
      { what: 'company', rows: company?.name ? [{ name: company.name, words: company.about, address: company.address, on: at(company.createdAt) }] : [] },
      { what: 'projects', rows: (company?.projects ?? []).map((p) => ({ name: p.name, address: p.address, words: p.about, status: p.status, on: at(p.createdAt) })) },
      { what: 'leads', rows: leads.map((l) => ({ name: open('project-lead', l.nameEncrypted), phone: open('project-lead', l.phoneEncrypted), status: l.status, note: open('project-lead', l.noteEncrypted), on: at(l.createdAt) })) },
    ];
  }
}

function diaryOf(secret: string, sealed: string): Record<string, Value> {
  const { place, address, price, size, unit, note } = openDetails(secret, sealed);
  return { place, address, price, size: size === null ? null : `${size} ${unit ?? ''}`.trim(), note };
}

/** Until when the copy can be downloaded; null = none was made ready, or its days are over. */
export async function dataReady(db: Db, userId: string): Promise<Date | null> {
  const last = await db.accountRequest.findFirst({ where: { userId, kind: 'DATA_EXPORT', outcome: 'READY' }, orderBy: { id: 'desc' }, select: { handledAt: true } });
  const until = last?.handledAt ? new Date(last.handledAt.getTime() + DATA_DAYS * DAY_MS) : null;
  return until && until > new Date() ? until : null;
}
