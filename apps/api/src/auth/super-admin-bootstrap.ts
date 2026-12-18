import { writeAudit } from '../audit/audit.js';
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { normalizeEmail } from '../common/email.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';

/**
 * The first Super Admin (the owner), made once on start from SUPER_ADMIN_EMAIL (Phase 1.10). Only when no Super
 * Admin exists yet: a second one is never made silently. The account has no password; the owner logs in with the
 * email code and then sets up the authenticator (2FA is always on for Super Admin).
 */
@Injectable()
export class SuperAdminBootstrap implements OnApplicationBootstrap {
  private readonly logger = new Logger('SuperAdminBootstrap');

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const email = this.config.superAdminEmail;
    if (!email) return;
    try {
      const made = await this.database.run({ kind: 'system', reason: 'first super admin' }, async (db) => {
        if ((await db.user.count({ where: { role: 'SUPER_ADMIN' } })) > 0) return false;
        const user = await db.user.create({
          data: {
            role: 'SUPER_ADMIN',
            status: 'ACTIVE',
            fullName: 'Super Admin',
            email,
            emailNormalized: normalizeEmail(email),
          },
          select: { id: true },
        });
        await writeAudit(db, { actorUserId: user.id, actorRole: 'SUPER_ADMIN', action: 'system.super_admin_created', entityType: 'user', entityId: user.id });
        return true;
      });
      if (made) this.logger.log('First Super Admin account made from SUPER_ADMIN_EMAIL');
    } catch {
      // Never stops the server: the most likely reason is that the email already belongs to a member account.
      this.logger.warn('First Super Admin account could not be made (is the email already used by a member account?)');
    }
  }
}
