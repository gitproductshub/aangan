import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsIn, IsInt, IsOptional, ValidateBy, ValidateNested } from 'class-validator';
import { isLateHours, isSupportAnswer, isSupportTime, type SupportAnswer, type SupportTime, TICKET_ALWAYS, TICKET_CATEGORIES, type TicketCategory, type TicketPriority } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { IsStaffDays } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type SupportKinds, type SupportNumbers, type SupportRules, SupportRulesService, type SupportStaff } from './support-rules.service.js';

class SupportContactResponse {
  /** +91 number for the Call button, or null when Aangan has not set one yet. */
  phone!: string | null;
  /** +91 number for the WhatsApp button, or null. */
  whatsapp!: string | null;
  /** When somebody answers: whole hours of the clock of India, the days with 0 = Sunday. */
  opens!: number;
  closes!: number;
  days!: readonly number[];
  /** The first answer within so many of these hours. */
  answer!: Record<TicketPriority, number>;
  /** What a ticket cannot be about now. */
  off!: TicketCategory[];
}

/** Two fields that belong together: the last one says whether all of them are right. */
const Whole = (check: (value: unknown) => boolean) => ValidateBy({ name: 'whole', validator: { validate: (_v, args) => check(args?.object), defaultMessage: () => 'whole' } });
class TimeBody implements SupportTime {
  @IsInt()
  opens!: number;

  @IsInt()
  closes!: number;

  @IsArray()
  @Whole(isSupportTime)
  days!: number[];
}
class AnswerBody implements SupportAnswer {
  @IsInt()
  urgent!: number;

  @IsInt()
  normal!: number;

  @IsInt()
  @Whole(isSupportAnswer)
  closeDays!: number;
}
class KindsBody implements SupportKinds {
  @IsArray()
  @ArrayUnique()
  @IsIn(TICKET_CATEGORIES, { each: true })
  urgent!: TicketCategory[];

  @IsArray()
  @ArrayUnique()
  @IsIn(TICKET_CATEGORIES.filter((c) => !TICKET_ALWAYS.includes(c)), { each: true })
  off!: TicketCategory[];
}
const IsNumberOrNone = () => ValidateBy({ name: 'number', validator: { validate: (v) => v === null || (typeof v === 'string' && /^\+91[6-9]\d{9}$/.test(v)), defaultMessage: () => 'number' } });
class NumbersBody implements SupportNumbers {
  @IsNumberOrNone()
  phone!: string | null;

  @IsNumberOrNone()
  whatsapp!: string | null;
}
class StaffBody implements SupportStaff {
  @IsStaffDays()
  days!: number;

  @ValidateBy({ name: 'late', validator: { validate: isLateHours, defaultMessage: () => 'late' } })
  late!: number;
}
/** What is not there stays as it is. */
class SupportRulesBody extends ReasonBody {
  @IsOptional()
  @ValidateNested()
  @Type(() => TimeBody)
  time?: TimeBody;

  @IsOptional()
  @ValidateNested()
  @Type(() => AnswerBody)
  answer?: AnswerBody;

  @IsOptional()
  @ValidateNested()
  @Type(() => KindsBody)
  kinds?: KindsBody;

  @IsOptional()
  @ValidateNested()
  @Type(() => NumbersBody)
  numbers?: NumbersBody;

  @IsOptional()
  @ValidateNested()
  @Type(() => StaffBody)
  staff?: StaffBody;
}

@ApiTags('support')
@Controller('support')
export class SupportController {
  constructor(private readonly rules: SupportRulesService) {}

  /** Aangan's own support number for the Call / WhatsApp buttons, and when somebody answers. Public. */
  @Get('contact')
  @ApiOkResponse({ type: SupportContactResponse })
  async contact(): Promise<SupportContactResponse> {
    const { numbers, time, answer, kinds } = await this.rules.current();
    return { ...numbers, ...time, answer: { URGENT: answer.urgent, NORMAL: answer.normal }, off: kinds.off };
  }
}

/** Aangan control > "Support" (P1 "Support settings"; Phase 10.10). */
@ApiTags('admin')
@Controller('admin/support-rules')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class SupportRulesController {
  constructor(private readonly rules: SupportRulesService) {}

  @Get()
  async view(): Promise<SupportRules & { defaults: SupportRules }> {
    return { ...(await this.rules.current()), defaults: this.rules.defaults };
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Body() { reason, ...wanted }: SupportRulesBody): Promise<void> {
    await this.rules.change(admin, wanted, reason);
  }
}
