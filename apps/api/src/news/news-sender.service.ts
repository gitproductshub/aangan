import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { Locale } from '../common/locale.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import { LiveEvents } from '../live/live-events.js';
import { BrandService } from '../brand/brand.service.js';
import { ChangedTexts } from '../texts/changed-texts.service.js';
import { newsWords } from './news-texts.js';
import { PushService } from './push.service.js';

const EVERY_MS = 2000;
/** How often the clock is asked: demo over, visit soon, "still available?" ... */
const DUE_MS = 2 * 60_000;
const AT_ONCE = 100;
/** So many messages go out side by side. */
const SIDE_BY_SIDE = 20;
/** After so many failures in a row a phone is given up; the app brings it back when it opens. */
const GIVE_UP = 10;
/** The list behind the bell goes back so far. */
const KEEP_DAYS = 90;
const SWEEP_MS = 6 * 3_600_000;
const SYSTEM: DbActor = { kind: 'system', reason: 'send news' };

/** The queue of the news (V5-10): the database wrote them, this takes them, tells the open screens and sends them to the phones. Several servers may do it at once: each one goes out once. */
@Injectable()
export class NewsSenderService implements OnModuleDestroy {
  private readonly logger = new Logger('NewsSender');
  private timer: NodeJS.Timeout | undefined;
  private over = false;
  private swept = 0;
  private asked = 0;

  constructor(
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
    private readonly push: PushService,
    private readonly texts: ChangedTexts,
    private readonly brand: BrandService,
  ) {}

  /** Called once the server listens (main.ts). */
  start(): void {
    const again = async () => {
      let sent = 0;
      try {
        if (Date.now() - this.asked > DUE_MS) await this.askClock();
        sent = await this.sendDue();
        if (Date.now() - this.swept > SWEEP_MS) await this.sweep();
      } catch {
        this.logger.warn('news could not be sent, trying again');
      }
      if (this.over) return;
      this.timer = setTimeout(() => void again(), sent === AT_ONCE ? 0 : EVERY_MS);
      this.timer.unref();
    };
    void again();
  }

  onModuleDestroy(): void {
    this.over = true;
    clearTimeout(this.timer);
  }

  /** What nobody did, but the clock brings: written once each by the database (app_news_due; of a paid place app_news_places). */
  async askClock(): Promise<void> {
    this.asked = Date.now();
    await this.database.run(SYSTEM, (db) => db.$executeRaw`SELECT app_news_due(), app_news_places()`);
  }

  async sendDue(): Promise<number> {
    const { taken, devices } = await this.database.run(SYSTEM, async (db) => {
      const taken = await db.$queryRaw<{ id: string; userId: string; kind: string; link: string; number: number | null; push: boolean }[]>`
        UPDATE news n SET sent_at = now()
        FROM users u
        WHERE u.id = n.user_id AND n.id IN (SELECT id FROM news WHERE sent_at IS NULL ORDER BY id LIMIT ${AT_ONCE} FOR UPDATE SKIP LOCKED)
        RETURNING n.id, n.user_id AS "userId", n.kind, n.link, n.number,
          (n.read_at IS NULL AND n.created_at > now() - interval '1 day' AND (u.status IN ('DEMO', 'ACTIVE') OR split_part(n.kind, '.', 1) IN ('ACCOUNT', 'SUPPORT'))) AS push`;
      const users = [...new Set(taken.filter((n) => n.push).map((n) => n.userId))];
      if (users.length === 0) return { taken, devices: [] };
      // A login that was ended gets nothing any more; one that only slept too long still does for a while (that is when a phone helps most).
      const devices = await db.$queryRaw<{ id: string; userId: string; sealed: string; locale: Locale; failures: number }[]>`
        SELECT d.id, d.user_id AS "userId", d.address_encrypted AS sealed, d.locale, d.failures
        FROM news_devices d JOIN sessions s ON s.id = d.session_id
        WHERE d.user_id = ANY (${users}::uuid[]) AND s.revoked_at IS NULL AND s.expires_at > now() - CASE WHEN s.parent_session_id IS NULL THEN interval '30 days' ELSE interval '0' END`;
      return { taken, devices };
    });
    for (const userId of new Set(taken.map((n) => n.userId))) this.live.tell(userId, 'news');

    const [changed, look] = await Promise.all([this.texts.current('NEWS'), this.brand.look()]);
    const jobs = taken.filter((n) => n.push).flatMap((news) => devices.filter((d) => d.userId === news.userId).map((device) => ({ news, device })));
    const gone = new Set<string>();
    const failed = new Set<string>();
    const well = new Set<string>();
    const work = async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const { news, device } = job;
        const words = newsWords(news.kind, news.number, device.locale, changed, look.name);
        if (!words || gone.has(device.id)) continue;
        const result = await this.push.send(device.sealed, { id: news.id, ...words, link: news.link, ...(look.icon && { icon: look.icon }) });
        (result === 'SENT' ? well : result === 'GONE' ? gone : failed).add(device.id);
      }
    };
    await Promise.all(Array.from({ length: SIDE_BY_SIDE }, work));
    const recovered = devices.filter((d) => d.failures > 0 && well.has(d.id)).map((d) => d.id);
    const worse = [...failed].filter((id) => !well.has(id));
    if (gone.size + recovered.length + worse.length > 0) {
      await this.database.run(SYSTEM, async (db) => {
        await db.newsDevice.deleteMany({ where: { id: { in: [...gone] } } });
        await db.newsDevice.updateMany({ where: { id: { in: recovered } }, data: { failures: 0 } });
        await db.newsDevice.updateMany({ where: { id: { in: worse } }, data: { failures: { increment: 1 } } });
        await db.newsDevice.deleteMany({ where: { id: { in: worse }, failures: { gte: GIVE_UP } } });
      });
    }
    return taken.length;
  }

  /** Old news, and phones of logins that are over. */
  async sweep(): Promise<void> {
    this.swept = Date.now();
    await this.database.run(SYSTEM, async (db) => {
      const old = new Date(Date.now() - KEEP_DAYS * 86_400_000);
      await db.news.deleteMany({ where: { createdAt: { lt: old } } });
      await db.newsDevice.deleteMany({ where: { OR: [{ session: { revokedAt: { not: null } } }, { session: { expiresAt: { lt: new Date(Date.now() - 30 * 86_400_000) } } }] } });
    });
  }
}
