import { HttpStatus, Injectable } from '@nestjs/common';
import { NEWS_CHOICES, type NewsChoice, newsGroupsFor } from '@aangan/validation';
import { AuthError } from '../auth/auth.errors.js';
import type { AuthMember } from '../auth/auth.service.js';
import { timeId } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import type { Locale } from '../common/locale.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import { LiveEvents } from '../live/live-events.js';
import { BrandService } from '../brand/brand.service.js';
import { ChangedTexts } from '../texts/changed-texts.service.js';
import { newsAreOn, newsWords } from './news-texts.js';
import { PushService } from './push.service.js';
import type { PushAddress } from './web-push.js';

export interface NewsLine {
  id: string;
  kind: string;
  title: string;
  text: string;
  link: string;
  createdAt: string;
  read: boolean;
}
export interface NewsNumbers {
  unread: number;
  /** For the browser, to ask for its address. */
  key: string;
  /** The language this login gets its news in on the phone; null = not on here. */
  device: Locale | null;
}

const asMember = (member: AuthMember): DbActor => ({ kind: 'member', userId: member.userId, role: member.role });
const SYSTEM: DbActor = { kind: 'system', reason: 'phone of the news' };

/** What a member was told, his phones and what he does not want to hear (V4-11; Phase 10.1). Each one sees only his own: the database makes sure. */
@Injectable()
export class NewsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
    private readonly push: PushService,
    private readonly texts: ChangedTexts,
    private readonly brand: BrandService,
  ) {}

  async list(member: AuthMember, query: ListQuery & { unread?: '1' }, locale: Locale): Promise<ListPage<NewsLine>> {
    const [changed, { brand }] = await Promise.all([this.texts.current('NEWS'), this.brand.current()]);
    const where = { userId: member.userId, ...(query.unread && { readAt: null }) };
    return this.database.run(asMember(member), async (db) => {
      const page = await readListPage(
        member.role,
        query,
        'desc',
        (args) => db.news.findMany({ ...args, where: { AND: [where, args.where] }, select: { id: true, kind: true, link: true, number: true, createdAt: true, readAt: true } }),
        () => db.news.count({ where }),
      );
      return {
        ...page,
        items: page.items.map(({ id, kind, link, number, createdAt, readAt }) => ({ id, kind, ...(newsWords(kind, number, locale, changed, brand.name) ?? { title: '', text: '' }), link, createdAt: createdAt.toISOString(), read: readAt !== null })),
      };
    });
  }

  async numbers(member: AuthMember): Promise<NewsNumbers> {
    const [unread, device] = await this.database.run(asMember(member), async (db) => [
      await db.news.count({ where: { userId: member.userId, readAt: null } }),
      await db.newsDevice.findFirst({ where: { userId: member.userId, sessionId: member.sessionId }, select: { locale: true } }),
    ] as const);
    return { unread, key: this.push.keys.publicKey, device: (device?.locale as Locale | undefined) ?? null };
  }

  /** Everything, or only what leads to this page (whatever stands behind its "?"). */
  async read(member: AuthMember, link?: string): Promise<void> {
    const page = link?.split('?')[0];
    const { count } = await this.database.run(asMember(member), (db) => db.news.updateMany({ where: { userId: member.userId, readAt: null, ...(page && { OR: [{ link: page }, { link: { startsWith: `${page}?` } }] }) }, data: { readAt: new Date() } }));
    if (count > 0) this.live.tell(member.userId, 'news');
  }

  async choices(member: AuthMember): Promise<{ off: NewsChoice[] }> {
    const row = await this.database.run(asMember(member), (db) => db.newsChoice.findUnique({ where: { userId: member.userId }, select: { off: true } }));
    return { off: NEWS_CHOICES.filter((c) => row?.off.includes(c)) };
  }

  async choose(member: AuthMember, wanted: NewsChoice[]): Promise<void> {
    const his: string[] = newsGroupsFor(member.role);
    const off = NEWS_CHOICES.filter((c) => wanted.includes(c) && his.includes(c));
    await this.database.run(asMember(member), (db) => db.newsChoice.upsert({ where: { userId: member.userId }, create: { userId: member.userId, off }, update: { off } }));
  }

  /** This browser shows the news from now on. A phone belongs to one real member: whoever had it before gets nothing there any more. */
  async deviceOn(member: AuthMember, address: PushAddress, locale: Locale): Promise<void> {
    if (!this.push.isAddress(address)) throw new AuthError('NOT_ALLOWED', HttpStatus.BAD_REQUEST);
    const addressHash = this.push.hash(address);
    const now = new Date();
    const data = { sessionId: member.sessionId, addressEncrypted: this.push.seal(address), locale, failures: 0, updatedAt: now };
    const isNew = await this.database.run(SYSTEM, async (db) => {
      const before = await db.newsDevice.findUnique({ where: { userId_addressHash: { userId: member.userId, addressHash } }, select: { id: true } });
      // A test account ("Switch panel") stands beside its Super Admin on the same phone.
      if (!member.test) await db.newsDevice.deleteMany({ where: { addressHash, userId: { not: member.userId } } });
      // One address for one login: the old one of this browser is over.
      await db.newsDevice.deleteMany({ where: { sessionId: member.sessionId, addressHash: { not: addressHash } } });
      await db.newsDevice.upsert({ where: { userId_addressHash: { userId: member.userId, addressHash } }, create: { id: timeId(), userId: member.userId, addressHash, ...data }, update: data });
      return !before;
    });
    if (!isNew) return;
    const { name, icon } = await this.brand.look();
    void this.push.send(data.addressEncrypted, { ...newsAreOn(locale, name), link: '/app/notifications', ...(icon && { icon }) });
  }

  async deviceOff(member: AuthMember): Promise<void> {
    await this.database.run(asMember(member), (db) => db.newsDevice.deleteMany({ where: { userId: member.userId, sessionId: member.sessionId } }));
  }
}
