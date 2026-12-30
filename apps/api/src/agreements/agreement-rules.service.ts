import { HttpStatus, Injectable } from '@nestjs/common';
import { AGREEMENT_KINDS, type AgreementKindName, isAanganLine, isAnswerDays, renamed } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { BrandService } from '../brand/brand.service.js';
import { DatabaseService } from '../database/database.service.js';
import { refuse } from '../listings/listing-refusal.js';
import { LiveEvents } from '../live/live-events.js';
import { SuperAdminSetting } from '../settings/provider-setting.js';
import { AANGAN_LINE, type AanganLine, LANGS } from './aangan-line.js';
import { ANSWER_DAYS } from './agreement-state.js';

/** How a new agreement is made now. */
export interface AgreementRules {
  /** So many days the other one has to answer. */
  days: number;
  line: AanganLine;
  /** No new one of these; those that run or wait go on. */
  off: AgreementKindName[];
}
/** How Aangan came. */
export const AGREEMENT_DEFAULTS: AgreementRules = { days: ANSWER_DAYS, line: AANGAN_LINE, off: [] };

const aLine = (stored: unknown): AanganLine | null => {
  const s = (stored ?? {}) as Record<string, unknown>;
  return LANGS.every((lang) => isAanganLine(s[lang])) ? { en: String(s.en), hi: String(s.hi), gu: String(s.gu) } : null;
};
const kinds = (stored: unknown): AgreementKindName[] | null => (Array.isArray(stored) ? AGREEMENT_KINDS.filter((k) => stored.includes(k)) : null);

/** Aangan control > Agreements (V4-1, V4-5, V4-6 "Super Admin settings"; Phase 10.8). An agreement that was made keeps its days, and the words that stood there. */
@Injectable()
export class AgreementRulesService {
  private readonly settings;

  constructor(
    database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly live: LiveEvents,
    private readonly brand: BrandService,
  ) {
    this.settings = {
      days: new SuperAdminSetting<number>(database, 'agreement.days', (stored) => (isAnswerDays(stored) ? stored : null), 'agreement.days.change'),
      line: new SuperAdminSetting<AanganLine>(database, 'agreement.line', aLine, 'agreement.line.change'),
      off: new SuperAdminSetting<AgreementKindName[]>(database, 'agreement.off', kinds, 'agreement.kinds.change'),
    };
  }

  async current(): Promise<AgreementRules> {
    const [days, line, off] = await Promise.all([this.settings.days.read(), this.settings.line.read(), this.settings.off.read()]);
    return { days: days ?? AGREEMENT_DEFAULTS.days, line: line ?? renamed(AGREEMENT_DEFAULTS.line, (await this.brand.current()).brand.name), off: off ?? AGREEMENT_DEFAULTS.off };
  }

  /** For a new one of this kind; refused while Super Admin has the kind off. */
  async forNew(kind: AgreementKindName): Promise<AgreementRules> {
    const rules = await this.current();
    if (rules.off.includes(kind)) throw refuse('AGREEMENT_OFF', HttpStatus.CONFLICT);
    return rules;
  }

  async change(admin: AuthMember, wanted: Partial<AgreementRules>, reason: string): Promise<void> {
    const by = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    const now = await this.current();
    if (wanted.days !== undefined && wanted.days !== now.days) await this.settings.days.change(by, wanted.days, now.days);
    if (wanted.line && LANGS.some((lang) => wanted.line?.[lang] !== now.line[lang])) await this.settings.line.change(by, wanted.line, now.line);
    const off = wanted.off && kinds(wanted.off);
    if (off && off.join() !== now.off.join()) await this.settings.off.change(by, off, now.off);
    // The buttons of the members come and go with it.
    this.live.tellAll('notices');
  }
}
