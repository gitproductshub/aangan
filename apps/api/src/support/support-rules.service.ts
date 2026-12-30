import { Inject, Injectable } from '@nestjs/common';
import { isIndianMobile, isLateHours, isStaffDays, isSupportAnswer, isSupportTime, STAFF_DAYS, SUPPORT, supportDue, type SupportAnswer, type SupportTime, TICKET_ALWAYS, TICKET_CATEGORIES, type TicketCategory, type TicketPriority } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { SuperAdminSetting } from '../settings/provider-setting.js';

type Stored = Prisma.InputJsonObject;
export interface SupportKinds {
  /** Urgent from the start, so the short time to answer counts. */
  urgent: TicketCategory[];
  /** Members cannot choose it. */
  off: TicketCategory[];
}
export interface SupportNumbers {
  /** +91 and 10 digits; null = no button. */
  phone: string | null;
  whatsapp: string | null;
}
export interface SupportStaff {
  /** Free days, or days on hold, that staff may give at most. The database keeps to it too (`app_staff_days`). */
  days: number;
  /** A late ticket goes up to Super Admin after so many support hours more; 0 = never. */
  late: number;
}
export interface SupportRules {
  time: SupportTime;
  answer: SupportAnswer;
  kinds: SupportKinds;
  numbers: SupportNumbers;
  staff: SupportStaff;
}

const kindsOf = (stored: unknown): TicketCategory[] => (Array.isArray(stored) ? TICKET_CATEGORIES.filter((c) => stored.includes(c)) : []);
const asKinds = (stored: unknown): SupportKinds => {
  const s = (stored ?? {}) as Record<string, unknown>;
  return { urgent: kindsOf(s.urgent), off: kindsOf(s.off).filter((c) => !TICKET_ALWAYS.includes(c)) };
};
const number = (v: unknown): string | null => (typeof v === 'string' && v.startsWith('+91') && isIndianMobile(v.slice(3)) ? v : null);
const asTime = (s: unknown): SupportTime | null => (isSupportTime(s) ? { opens: s.opens, closes: s.closes, days: [...s.days].sort() } : null);
const asAnswer = (s: unknown): SupportAnswer | null => (isSupportAnswer(s) ? { urgent: s.urgent, normal: s.normal, closeDays: s.closeDays } : null);
const asStaff = (stored: unknown): SupportStaff | null => {
  const { days, late } = (stored ?? {}) as Record<string, unknown>;
  return isStaffDays(days) && isLateHours(late) ? { days, late } : null;
};

/** Aangan control > Support (P1 "Support settings"; Phase 10.10). What a ticket was promised stays: only new ones follow a new rule. */
@Injectable()
export class SupportRulesService {
  readonly defaults: SupportRules;
  private readonly settings;

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
  ) {
    this.defaults = {
      time: { opens: SUPPORT.opens, closes: SUPPORT.closes, days: SUPPORT.days },
      answer: { urgent: SUPPORT.answer.URGENT, normal: SUPPORT.answer.NORMAL, closeDays: SUPPORT.closeDays },
      kinds: { urgent: [], off: [] },
      // As the server was started with (SUPPORT_PHONE, SUPPORT_WHATSAPP).
      numbers: { phone: config.support.phone, whatsapp: config.support.whatsapp },
      staff: { days: STAFF_DAYS, late: 0 },
    };
    const one = (key: keyof SupportRules, parse: (stored: unknown) => object | null) => new SuperAdminSetting<Stored>(database, `support.${key}`, parse as (stored: unknown) => Stored | null, `support.${key}.change`);
    this.settings = {
      time: one('time', asTime),
      answer: one('answer', asAnswer),
      kinds: one('kinds', asKinds),
      numbers: one('numbers', (s) => ({ phone: number((s as SupportNumbers | null)?.phone), whatsapp: number((s as SupportNumbers | null)?.whatsapp) })),
      staff: one('staff', asStaff),
    };
  }

  async current(): Promise<SupportRules> {
    const names = Object.keys(this.settings) as (keyof SupportRules)[];
    const stored = await Promise.all(names.map((name) => this.settings[name].read()));
    return Object.fromEntries(names.map((name, i) => [name, stored[i] ?? this.defaults[name]])) as unknown as SupportRules;
  }

  /** The first answer by then, for a ticket of now (or asked at `from`). */
  async due(priority: TicketPriority, from: Date): Promise<Date> {
    const { time, answer } = await this.current();
    return supportDue(from, priority === 'URGENT' ? answer.urgent : answer.normal, time);
  }

  /** How urgent a new ticket of this kind is from the start. */
  async priorityOf(category: TicketCategory): Promise<TicketPriority> {
    return (await this.current()).kinds.urgent.includes(category) ? 'URGENT' : 'NORMAL';
  }

  async change(admin: AuthMember, wanted: Partial<SupportRules>, reason: string): Promise<void> {
    const by = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    const now = await this.current();
    for (const name of Object.keys(this.settings) as (keyof SupportRules)[]) {
      const next = wanted[name] && this.settings[name].parse(wanted[name]);
      if (next && JSON.stringify(next) !== JSON.stringify(now[name])) await this.settings[name].change(by, next, now[name] as unknown as Stored);
    }
  }
}
