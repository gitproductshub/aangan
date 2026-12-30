import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, ValidateBy, ValidateIf } from 'class-validator';
import { DEAL_FEE_KINDS, DEAL_KINDS, DEAL_STAGES, type DealFeeKind, type DealKind, type DealStage, isDealFee, isPaidDay, LIMITS } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { ForAPrivateLook } from '../auth/look.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsFullName, IsNote, IsRupees, OrNull } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type DealFee, type DealFull, type DealInput, type DealLine, DealsService, type DealSummary } from './deals.service.js';

const SHOW = ['OPEN', 'DUE', 'ALL', ...DEAL_STAGES] as const;
class DealsQuery extends ListQuery {
  @IsOptional()
  @IsIn(SHOW)
  show?: (typeof SHOW)[number];

  /** Only those of this customer of his. */
  @IsOptional()
  @IsUUID()
  customer?: string;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;
}
/** The commission fits the kind of deal: percent of a price, months of a rent. */
const FeeFits = (kindOf: (body: object) => DealKind | undefined) =>
  ValidateBy({ name: 'dealFee', validator: { validate: (v, args) => (kindOf(args?.object ?? {}) ? [kindOf(args?.object ?? {}) as DealKind] : DEAL_KINDS).some((kind) => isDealFee((args?.object as { feeKind: DealFeeKind }).feeKind, v, kind)), defaultMessage: () => 'fee' } });
class DealBody implements DealInput {
  @IsIn(DEAL_KINDS)
  kind!: DealKind;

  @CleanText()
  @IsFullName()
  name!: string;

  @OrNull()
  @IsUUID()
  customerId!: string | null;

  @OrNull()
  @IsUUID()
  listingId!: string | null;

  @OrNull()
  @CleanText()
  @IsNote()
  place!: string | null;

  @OrNull()
  @IsRupees()
  amount!: number | null;

  @OrNull()
  @IsIn(DEAL_FEE_KINDS)
  feeKind!: DealFeeKind | null;

  /** Kind and number come together, or none of them. */
  @ValidateIf((body: DealBody) => body.feeKind !== null || body.fee !== null)
  @FeeFits((body) => (body as DealBody).kind)
  fee!: number | null;

  @OrNull()
  @CleanText()
  @IsNote()
  note!: string | null;
}
/** Done says for how much and with which commission; every other stage only its name. */
class StageBody {
  @IsIn(DEAL_STAGES)
  stage!: DealStage;

  @ValidateIf((body: StageBody) => body.stage === 'DONE' || body.amount !== undefined)
  @IsRupees()
  amount?: number;

  @ValidateIf((body: StageBody) => body.stage === 'DONE' || body.feeKind !== undefined)
  @IsIn(DEAL_FEE_KINDS)
  feeKind?: DealFeeKind;

  @ValidateIf((body: StageBody) => body.stage === 'DONE' || body.fee !== undefined)
  @FeeFits(() => undefined)
  fee?: number;
}
class PaymentBody {
  @IsRupees()
  amount!: number;

  /** The day it came; not one that is still to come. */
  @ValidateBy({ name: 'paidDay', validator: { validate: (v) => isPaidDay(v), defaultMessage: () => 'day' } })
  day!: string;
}

/** Deals and commission of a broker (P4, V4-7; Phase 5.4): his own record; no money goes through Aangan. */
@ApiTags('broker')
@Controller('broker/deals')
@Feature('deals')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BROKER')
export class DealsController {
  constructor(private readonly deals: DealsService) {}

  @Get()
  @ForAPrivateLook()
  async list(@CurrentMember() member: AuthMember, @Query() { show, q, customer, ...page }: DealsQuery): Promise<ListPage<DealLine>> {
    return this.deals.list(member, { show, q, customer }, page);
  }

  @Get('summary')
  @ForAPrivateLook()
  async summary(@CurrentMember() member: AuthMember): Promise<DealSummary> {
    return this.deals.summary(member);
  }

  @Get('usual')
  @ForAPrivateLook()
  async usual(@CurrentMember() member: AuthMember): Promise<Record<DealKind, DealFee | null>> {
    return this.deals.usual(member);
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  async add(@CurrentMember() member: AuthMember, @Body() body: DealBody): Promise<{ id: string }> {
    return this.deals.add(member, body);
  }

  @Get(':id')
  @ForAPrivateLook()
  async one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<DealFull> {
    return this.deals.one(member, id);
  }

  @Post(':id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: DealBody): Promise<void> {
    await this.deals.change(member, id, body);
  }

  @Post(':id/stage')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async stage(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { stage, amount, feeKind, fee }: StageBody): Promise<void> {
    await this.deals.setStage(member, id, stage, stage === 'DONE' && amount && feeKind && fee ? { amount, feeKind, fee } : null);
  }

  @Post(':id/payments')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async pay(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { amount, day }: PaymentBody): Promise<void> {
    await this.deals.pay(member, id, amount, day);
  }

  @Post(':id/payments/:paymentId/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async unpay(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('paymentId', ParseUUIDPipe) paymentId: string): Promise<void> {
    await this.deals.unpay(member, id, paymentId);
  }

  @Post(':id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.deals.remove(member, id);
  }

  @Post(':id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.deals.restore(member, id);
  }
}
