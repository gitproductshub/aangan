import { Inject, Injectable } from '@nestjs/common';
import type { CustomerKind, CustomerMode } from '@aangan/validation';
import { maskPhone } from '../account/phone-change.service.js';
import { actorOf } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';

export interface CustomerStart {
  /** The first-time questions are still to be answered (or skipped). */
  guide: boolean;
  kinds: CustomerKind[];
  mode: CustomerMode;
  city: string | null;
  /** "+91 98••••3210". */
  phoneMasked: string | null;
}

/** Start of the customer's panel (P5 Mode switch, Onboarding; Phase 3.1). */
@Injectable()
export class CustomerService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async start(member: AuthMember): Promise<CustomerStart> {
    const user = await this.database.run(actorOf(member), (db) =>
      db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { city: true, phoneEncrypted: true, customerProfile: true } }),
    );
    const own = user.customerProfile;
    const phone = user.phoneEncrypted ? decryptText(this.config.hashSecret, 'phone', user.phoneEncrypted) : null;
    return {
      guide: !own?.guideOverAt,
      kinds: (own?.kinds ?? []) as CustomerKind[],
      mode: (own?.mode ?? 'BUY') as CustomerMode,
      city: user.city,
      phoneMasked: phone ? maskPhone(phone) : null,
    };
  }

  /** The answers of the first-time questions, or the same answers changed later. */
  async answer(member: AuthMember, input: { kinds: CustomerKind[]; city: string; mode: CustomerMode }): Promise<void> {
    const data = { kinds: input.kinds, mode: input.mode, guideOverAt: new Date() };
    await this.database.run(actorOf(member), async (db) => {
      const { count } = await db.user.updateMany({ where: { id: member.userId, OR: [{ city: null }, { city: { not: input.city } }] }, data: { city: input.city } });
      if (count > 0) await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'account.profile_update', entityType: 'user', entityId: member.userId });
      await db.customerProfile.upsert({ where: { userId: member.userId }, create: { userId: member.userId, ...data }, update: data });
    });
  }

  /** "Skip": the questions do not come again; what was answered before stays. */
  async skip(member: AuthMember): Promise<void> {
    await this.save(member, { guideOverAt: new Date() });
  }

  async setMode(member: AuthMember, mode: CustomerMode): Promise<void> {
    await this.save(member, { mode });
  }

  private async save(member: AuthMember, data: { mode?: CustomerMode; guideOverAt?: Date }): Promise<void> {
    await this.database.run(actorOf(member), (db) => db.customerProfile.upsert({ where: { userId: member.userId }, create: { userId: member.userId, ...data }, update: data }));
  }
}
