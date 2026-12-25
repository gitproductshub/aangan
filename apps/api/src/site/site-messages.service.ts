import { HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { CaptchaService } from '../captcha/captcha.service.js';
import { keyedHash } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import { today } from '../listings/per-day.service.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { OtpError } from '../otp/otp.errors.js';

/** So many a day from one number, and from everybody together: the emails of a day are also needed for the login codes. */
export const MESSAGES_PER_PHONE = 3;
const MESSAGES_PER_DAY = 50;
const KEEP_MS = 2 * 86_400_000;
const SYSTEM: DbActor = { kind: 'system', reason: 'message from the website' };

/** "Contact us" of the website (Phase 4.1): the message goes to Super Admin by email. Nothing of it is kept, only a counter. */
@Injectable()
export class SiteMessagesService {
  private readonly logger = new Logger(SiteMessagesService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly captcha: CaptchaService,
    private readonly messaging: MessagingService,
  ) {}

  /** `phone`: the 10 digits. */
  async send(name: string, phone: string, text: string, token: string | undefined): Promise<void> {
    await this.captcha.human(token);
    const now = new Date();
    const phoneHash = keyedHash(this.config.hashSecret, 'phone', `+91${phone}`);
    const { id, to } = await this.database.run(SYSTEM, async (db) => {
      // One after the other, so many at the same moment cannot get past the limit.
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('site_messages'))`;
      await db.siteMessage.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - KEEP_MS) } } });
      const day = { createdAt: { gte: today(now) } };
      const full = (await db.siteMessage.count({ where: day })) >= MESSAGES_PER_DAY || (await db.siteMessage.count({ where: { ...day, phoneHash } })) >= MESSAGES_PER_PHONE;
      if (full) throw new HttpException({ statusCode: HttpStatus.TOO_MANY_REQUESTS, code: 'MESSAGE_DAY_FULL' }, HttpStatus.TOO_MANY_REQUESTS);
      const admins = await db.user.findMany({ where: { role: 'SUPER_ADMIN', status: 'ACTIVE' }, select: { email: true }, orderBy: { createdAt: 'asc' }, take: 5 });
      return { ...(await db.siteMessage.create({ data: { phoneHash }, select: { id: true } })), to: admins.map((a) => a.email) };
    });
    // One admin got it = it has arrived.
    const sent = await Promise.allSettled(to.map((email) => this.messaging.sendSiteMessage(email, { name, phone: `+91 ${phone}`, text })));
    if (sent.some((s) => s.status === 'fulfilled')) return;
    this.logger.error('A message from the website reached nobody');
    await this.database.run(SYSTEM, (db) => db.siteMessage.deleteMany({ where: { id } }));
    throw new OtpError('SERVICE_UNAVAILABLE', HttpStatus.SERVICE_UNAVAILABLE);
  }
}
