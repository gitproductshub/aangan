import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { FILE_RULES, type FileKind, floorsFit, LISTING_FIELDS, type ListingKind, type ListingPurpose, type PropertyForm } from '@aangan/validation';
import { actorOf, type MemberRole, withTests } from '../admin/members.service.js';
import { accountView } from '../auth/account-state.js';
import type { AuthMember } from '../auth/auth.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { THERE } from './admin-listings.service.js';
import type { Sent as SentFile } from './file-keeper.service.js';
import { placesUsed } from './free-listings.service.js';
import type { ListingBody } from './listing-body.js';
import { type ListingFile, STILL_THERE } from './listing-files.js';
import { ListingFilesService } from './listing-files.service.js';
import { stateOf } from './listing-life.js';
import { aanganLog, TITLE } from './listing-log.js';
import { refuse } from './listing-refusal.js';
import { FULL, isComplete, type ListingFull, listingFull, type ListingRow, missingOf } from './listing-view.js';
import { MyListingsService, notAsked } from './my-listings.service.js';
import { MyLiveService } from './my-live.service.js';
import { MyPlanService } from '../plans/my-plan.service.js';
import { VideoMinutesService } from './video-minutes.service.js';

/** What Aangan may put right: every answer but sell or rent (that is another property), and whose it is (only its broker knows). */
export type Correction = Omit<ListingBody, 'step' | 'purpose' | 'whose' | 'ownerName' | 'ownerPhone'>;
/** A property that Aangan puts in for a member, as the steps show it. */
export interface HelpedListing extends ListingFull {
  owner: { id: string; fullName: string; role: MemberRole };
  /** His free places, and how long a video may be: the steps ask for both. */
  used: number;
  most: number | null;
  videoMinutes: number;
  photos: number;
}
const WHO = { id: true, fullName: true, role: true, status: true, demoEndsAt: true, demoStartedAt: true, createdAt: true } as const satisfies Prisma.UserSelect;

/**
 * Aangan and the property of a member (P7 "Listing"; Phase 9.7): put one in for him, correct one, sold / renew / end, hide and show. The steps of an owner run
 * through his own engine (MyListingsService, MyLiveService); the database is asked as the one who works, so it opens only what his rights are about.
 */
@Injectable()
export class ListingHelpService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
    private readonly mine: MyListingsService,
    private readonly up: MyLiveService,
    private readonly plan: MyPlanService,
    private readonly video: VideoMinutesService,
    private readonly files: ListingFilesService,
  ) {}

  /** The first step of a new one: what kind of property. It is a draft of the member from here on. */
  async start(by: AuthMember, memberId: string, input: { purpose: ListingPurpose; typeId: string }): Promise<{ id: string }> {
    const member = await this.memberOf(by, (db) => db.user.findFirst({ where: { id: memberId, isHouse: false, role: { in: ['CUSTOMER', 'BROKER', 'DEVELOPER'] } }, select: WHO }), null);
    return this.told(by, member, this.mine.start(member, input));
  }

  async one(by: AuthMember, id: string): Promise<HelpedListing> {
    const member = await this.draftOf(by, id);
    const [full, { properties: most = null, photos = FILE_RULES.PHOTO.most, videoMinutes }] = await Promise.all([this.mine.one(member, id), this.plan.limits(member)]);
    const used = most === null ? 0 : await this.database.run(actorOf(member), (db) => placesUsed(db, member.userId));
    return { ...full, owner: { id: member.userId, fullName: member.fullName, role: member.role as MemberRole }, used, most, videoMinutes, photos: photos! };
  }

  async save(by: AuthMember, id: string, body: ListingBody): Promise<void> {
    await this.mine.save(await this.draftOf(by, id), id, body);
  }

  /** To the check, like one its owner sends. A broker first says whose property it is (V3-9): his goes back to him as a draft. */
  async send(by: AuthMember, id: string, reason: string): Promise<{ status: 'WAITING' | 'LIVE' | 'DRAFT' }> {
    const member = await this.draftOf(by, id, reason);
    if (member.role !== 'BROKER') return this.told(by, member, this.mine.send(member, id));
    await this.database.run(actorOf(member), async (db) => {
      const row = await db.listing.findFirst({ where: { id, status: 'DRAFT', ...THERE }, include: FULL });
      if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      if (!isComplete(row)) throw refuse('LISTING_NOT_COMPLETE', HttpStatus.CONFLICT);
      await db.listing.updateMany({ where: { id, status: 'DRAFT' }, data: { step: 'owner' } });
      await aanganLog(db, by, 'listing.help_give', member.userId, row, reason);
    });
    return this.told(by, member, Promise.resolve({ status: 'DRAFT' as const }));
  }

  /** Thrown away before it was sent. */
  async remove(by: AuthMember, id: string): Promise<void> {
    const member = await this.draftOf(by, id);
    await this.told(by, member, this.mine.remove(member, id));
  }

  /** The files of a draft that Aangan writes: as if its owner added them. The papers stay his own business. */
  async addFile(by: AuthMember, id: string, kind: FileKind, body: SentFile): Promise<ListingFile> {
    return this.files.add(await this.draftOf(by, id), id, { kind }, body);
  }
  async orderFiles(by: AuthMember, id: string, ids: string[]): Promise<void> {
    await this.files.order(await this.draftOf(by, id), id, ids);
  }
  async removeFile(by: AuthMember, id: string, file: string): Promise<void> {
    await this.files.remove(await this.draftOf(by, id), id, file);
  }
  async restoreFile(by: AuthMember, id: string, file: string): Promise<ListingFile> {
    return this.files.restore(await this.draftOf(by, id), id, file);
  }

  /** Price, area, kind, photos ...: put right where it stands, so one that is Live stays Live. `photos` = those that stay, in their order. */
  async correct(by: AuthMember, id: string, answers: Correction, photos: string[] | undefined, reason: string): Promise<void> {
    const secret = this.config.hashSecret;
    const member = await this.ownerOf(by, id, reason);
    const now = new Date();
    await this.told(by, member, this.database.run(withTests(by), async (db) => {
      const old = await this.sent(db, id);
      const { data, form } = await this.mine.answers(db, member.role, old, answers);
      // Another kind of property asks other questions: what only the old one had goes away.
      const kind: ListingKind = { form: (form ?? 'OTHER') as PropertyForm, purpose: old.purpose as ListingPurpose };
      const other = answers.typeId !== undefined && answers.typeId !== old.typeId;
      const next = { ...data, ...(other ? notAsked(kind) : {}), ...(answers.areaId ? { areaText: null } : {}) };
      // Nothing that is needed goes away; a question that is newer than the property itself is not asked here.
      const then = { ...old, ...next, type: { form: kind.form } } as unknown as ListingRow;
      const open = other ? [] : missingOf(old);
      if (missingOf(then).some((field) => !open.includes(field)) || !floorsFit(then)) throw refuse('LISTING_NOT_COMPLETE', HttpStatus.CONFLICT);
      if (photos) await this.arrange(db, id, photos, now);
      const { count } = await db.listing.updateMany({ where: { id, status: old.status, deletedAt: null }, data: { ...next, correctedAt: now } });
      if (count === 0) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      const row = await this.sent(db, id);
      const [was, is] = [listingFull(secret, old, now), listingFull(secret, row, now)];
      const corrected: string[] = LISTING_FIELDS.filter((field) => !isDeepStrictEqual(was[field], is[field]));
      if (!isDeepStrictEqual(was.files.map((f) => f.id), is.files.map((f) => f.id))) corrected.push('photos');
      await aanganLog(db, by, 'listing.correct', member.userId, row, reason, { corrected, ...(was.price === is.price ? {} : { from: was.price, to: is.price }) });
    }));
  }

  /** A better photo that the member sent to Aangan. */
  async addPhoto(by: AuthMember, id: string, kind: FileKind, body: SentFile, reason: string): Promise<ListingFile> {
    const member = await this.ownerOf(by, id, reason);
    return this.told(
      by,
      member,
      this.files.add(member, id, { kind }, body, true, async (db) => {
        await db.listing.updateMany({ where: { id }, data: { correctedAt: new Date() } });
        await aanganLog(db, by, 'listing.photo_add', member.userId, await db.listing.findUniqueOrThrow({ where: { id }, select: { id: true, ...TITLE } }), reason);
      }),
    );
  }

  /** What the owner does himself with one tap, for one who called. */
  async sold(by: AuthMember, id: string, reason: string): Promise<void> {
    const member = await this.ownerOf(by, id, reason);
    await this.told(by, member, this.up.sold(member, id));
  }
  async renew(by: AuthMember, id: string, reason: string): Promise<void> {
    const member = await this.ownerOf(by, id, reason);
    await this.told(by, member, this.up.renew(member, id));
  }

  /** Over from today; the owner can renew it. */
  end(by: AuthMember, id: string, reason: string): Promise<void> {
    return this.work(by, id, reason, 'listing.end', (row, now) => (['LIVE', 'HIDDEN'].includes(stateOf(row, now)) ? { liveUntil: now, negotiating: false } : null));
  }

  /** Nobody finds it until Aangan shows it again; the owner reads why. */
  hide(by: AuthMember, id: string, reason: string): Promise<void> {
    return this.work(by, id, reason, 'listing.hide', (row, now) => (row.status === 'LIVE' && !row.heldAt ? { heldAt: now, heldReason: reason } : null));
  }

  /** Several at once (P7 "bulk approve/hide"). */
  async hideMany(by: AuthMember, ids: string[], reason: string): Promise<{ done: number; skipped: number }> {
    let done = 0;
    for (const id of ids) {
      try {
        await this.hide(by, id, reason);
        done++;
      } catch (error) {
        // Sold, taken away or hidden meanwhile: the others go on.
        if (!(error instanceof Error && 'getStatus' in error)) throw error;
      }
    }
    return { done, skipped: ids.length - done };
  }

  /** Seen again. "Still available?" starts anew: its owner could not answer it meanwhile. */
  show(by: AuthMember, id: string, reason: string): Promise<void> {
    return this.work(by, id, reason, 'listing.show', (row, now) => (row.status === 'LIVE' && row.heldAt ? { heldAt: null, heldReason: null, confirmedAt: now } : null));
  }

  private async work(by: AuthMember, id: string, reason: string, action: 'listing.end' | 'listing.hide' | 'listing.show', change: (row: ListingRow, now: Date) => Prisma.ListingUpdateManyMutationInput | null): Promise<void> {
    const now = new Date();
    const owner = await this.database.run(withTests(by), async (db) => {
      const row = await this.sent(db, id);
      const data = change(row, now);
      const { count } = data ? await db.listing.updateMany({ where: { id, status: 'LIVE', deletedAt: null, heldAt: row.heldAt }, data }) : { count: 0 };
      if (count === 0) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      await aanganLog(db, by, action, row.ownerId, row, reason);
      return row.ownerId;
    });
    this.live.tell(owner, 'listings');
    this.live.tell(by.userId, 'approvals');
  }

  private async sent(db: Db, id: string): Promise<ListingRow> {
    const row = await db.listing.findFirst({ where: { id, status: { not: 'DRAFT' }, ...THERE }, include: FULL });
    if (!row) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
    return row;
  }

  /** These photos stay, in this order; the others go. One that is not of this property changes nothing. */
  private async arrange(db: Db, id: string, photos: string[], now: Date): Promise<void> {
    const have = await db.listingFile.findMany({ where: { ...STILL_THERE, listingId: id, kind: 'PHOTO' }, orderBy: { position: 'asc' }, select: { id: true } });
    const stay = [...new Set(photos)].filter((p) => have.some((f) => f.id === p));
    const gone = have.flatMap((f) => (stay.includes(f.id) ? [] : [f.id]));
    if (gone.length > 0) await db.listingFile.updateMany({ where: { id: { in: gone } }, data: { deletedAt: now } });
    await db.$executeRaw`UPDATE listing_files f SET position = n.at::int FROM unnest(${stay}::uuid[]) WITH ORDINALITY AS n(id, at) WHERE f.id = n.id AND f.listing_id = ${id}::uuid`;
  }

  private draftOf(by: AuthMember, id: string, reason: string | null = null): Promise<AuthMember> {
    return this.memberOf(by, async (db) => (await db.listing.findFirst({ where: { id, byStaff: true, ...THERE }, select: { owner: { select: WHO } } }))?.owner ?? null, reason);
  }
  private ownerOf(by: AuthMember, id: string, reason: string): Promise<AuthMember> {
    return this.memberOf(by, async (db) => (await db.listing.findFirst({ where: { id, status: { not: 'DRAFT' }, ...THERE }, select: { owner: { select: WHO } } }))?.owner ?? null, reason);
  }

  /** The member, for his own engine; `helper` says who really works, and makes the database see only him. */
  private async memberOf(by: AuthMember, find: (db: Db) => Promise<Prisma.UserGetPayload<{ select: typeof WHO }> | null>, reason: string | null): Promise<AuthMember> {
    const who = await this.database.run(withTests(by), find);
    if (!who) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
    const { status } = accountView(who.status, who.demoEndsAt, who.demoStartedAt ?? who.createdAt, new Date());
    return { ...by, userId: who.id, role: who.role, status, fullName: who.fullName, email: '', demo: null, rights: [], team: null, test: null, helper: { by, reason } };
  }

  /** Done: the owner's open screens, and those of the one who worked. */
  private async told<T>(by: AuthMember, member: AuthMember, work: Promise<T>): Promise<T> {
    const answer = await work;
    this.live.tell(member.userId, 'listings');
    this.live.tell(by.userId, 'approvals');
    return answer;
  }
}
