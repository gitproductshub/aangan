import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateBy, ValidateIf, ValidateNested } from 'class-validator';
import { AGREEMENT_DAYS, FEE_KINDS, type FeeKind, isAgreementWords, isSplit, LIMITS, LISTING_PURPOSES, type ListingPurpose, UNIT_STATES, type UnitState } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { AlwaysOn, Feature, PanelPart } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsInviteCode, IsReason } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import type { Sent } from '../listings/my-listings.service.js';
import { type AanganLine, type Lang, LANGS } from './aangan-line.js';
import { AGREEMENT_TABS, type AgreementTab } from './agreement-state.js';
import type { AgreementFull, AgreementLine, Terms } from './agreement-view.js';
import { AgreementRulesService } from './agreement-rules.service.js';
import { AgreementsService, type LentLine, type LentProject, type LentUnit, MARKS, type Mark, type Ticks, type WithBroker } from './agreements.service.js';
import { type BrokerPage, BrokersService, MOST_PAGES } from './brokers.service.js';
import { type HelpAsked, type HelpOffer, HelpingService } from './helping.service.js';
import { type NeedLine, NeedsService } from './needs.service.js';
import { PublicWords } from '../words/public-words.decorator.js';

export class TicksBody implements Ticks {
  /** How many seconds ago the two boxes were ticked: the clock of a phone may be wrong. */
  @IsInt()
  @Min(0)
  @Max(86_400)
  terms!: number;

  @IsInt()
  @Min(0)
  @Max(86_400)
  money!: number;

  @IsIn(LANGS)
  lang!: Lang;
}
export class TermsBody implements Terms {
  @IsIn(FEE_KINDS)
  feeKind!: FeeKind;

  @IsNumber()
  /** The wider of the two limits; which one counts depends on the agreement (`fits` of the service). */
  @ValidateBy({ name: 'fee', validator: { validate: (v, args) => isSplit((args?.object as TermsBody).feeKind, v), defaultMessage: () => 'fee' } })
  fee!: number;

  @IsIn(AGREEMENT_DAYS)
  days!: number;

  @IsBoolean()
  exclusive!: boolean;

  @ValidateIf((_, value) => value !== null)
  @CleanText()
  @ValidateBy({ name: 'agreementWords', validator: { validate: isAgreementWords, defaultMessage: () => 'words' } })
  words!: string | null;
}
export class TicksOnly {
  @IsObject()
  @ValidateNested()
  @Type(() => TicksBody)
  ticks!: TicksBody;
}
export class GiveBody extends TicksOnly {
  @IsString()
  @MaxLength(200)
  pick!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => TermsBody)
  terms!: TermsBody;
}
class SendBody extends GiveBody {
  @IsUUID()
  listingId!: string;
}
class NeedBody extends TicksOnly {
  @IsUUID()
  customerId!: string;

  @IsString()
  @MaxLength(200)
  pick!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => TermsBody)
  terms!: TermsBody;
}
/** The version that was on the screen. */
class NoBody {
  @IsInt()
  @Min(1)
  @Max(100)
  no!: number;
}
class AcceptBody extends TicksOnly {
  @IsInt()
  @Min(1)
  @Max(100)
  no!: number;
}
class CounterBody extends AcceptBody {
  @IsObject()
  @ValidateNested()
  @Type(() => TermsBody)
  terms!: TermsBody;
}
class RejectBody extends NoBody {
  @ValidateIf((b: RejectBody) => !!b.note)
  @CleanText()
  @IsReason()
  note?: string;
}
class EndBody {
  @CleanText()
  @IsReason()
  reason!: string;
}
class MarkBody {
  @IsIn(MARKS)
  what!: Mark;
}
class TabQuery extends ListQuery {
  @IsIn(AGREEMENT_TABS)
  tab!: AgreementTab;
}
class UnitsQuery extends ListQuery {
  @IsOptional()
  @IsIn(UNIT_STATES)
  status?: UnitState;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;
}
class BrokersQuery {
  /** One of the three: a property, a customer of a broker's own book, or a builder's project. */
  @ValidateIf((query: BrokersQuery) => query.customerId === undefined && query.projectId === undefined)
  @IsUUID()
  listingId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @CleanText()
  @IsString()
  @MinLength(2)
  @MaxLength(LIMITS.search)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MOST_PAGES - 1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  seed?: number;

  /** Only who works in the area of this property (Phase 5.1). */
  @IsOptional()
  @IsIn(['1'])
  area?: '1';
}
class CodeParam {
  @IsInviteCode()
  code!: string;
}
class StartBody {
  @IsIn(LISTING_PURPOSES)
  purpose!: ListingPurpose;

  @IsUUID()
  typeId!: string;
}

/** "My agreements" of customers, brokers, builders, vendors and developers (V4; Phase 3.9, 6.6, 6.8, 7.8, 7.10). No @Team: for a builder's company only its owner signs, and only he reads them. */
@ApiTags('agreements')
@Controller()
@AlwaysOn()
@UseGuards(SessionGuard, RolesGuard)
@Roles('CUSTOMER', 'BROKER', 'BUILDER', 'VENDOR', 'DEVELOPER')
export class AgreementsController {
  constructor(
    private readonly agreements: AgreementsService,
    private readonly brokers: BrokersService,
    private readonly helping: HelpingService,
    private readonly needs: NeedsService,
    private readonly rules: AgreementRulesService,
  ) {}

  @Get('agreements')
  list(@CurrentMember() member: AuthMember, @Query() { tab, ...page }: TabQuery): Promise<ListPage<AgreementLine>> {
    return this.agreements.list(member, tab, page);
  }

  @Get('agreements/numbers')
  numbers(@CurrentMember() member: AuthMember): Promise<{ waiting: number }> {
    return this.agreements.numbers(member);
  }

  /** Aangan's own line (V4-1), to be read before the boxes are ticked. */
  @Get('agreements/line')
  async line(): Promise<AanganLine> {
    return (await this.rules.current()).line;
  }

  /** With which broker this property of the member is, or who was asked; null = nobody. */
  @Get('my-listings/:id/broker')
  @PanelPart()
  @Roles('CUSTOMER', 'DEVELOPER')
  withBroker(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ agreement: WithBroker | null }> {
    return this.agreements.withBroker(member, id);
  }

  /** To which other brokers this property of a broker is given, or who was asked (Phase 5.6). */
  @Get('my-listings/:id/brokers')
  @PanelPart()
  @Roles('BROKER')
  withBrokers(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ items: WithBroker[] }> {
    return this.agreements.withBrokers(member, id);
  }

  /** "Given to me": the properties that agreements open for this broker now. */
  @Get('agreements/properties')
  @PanelPart()
  @Roles('BROKER')
  lent(@CurrentMember() member: AuthMember, @Query() page: ListQuery): Promise<ListPage<LentLine>> {
    return this.agreements.lent(member, page);
  }

  /** The same for projects of builders (Phase 6.6). */
  @Get('agreements/projects')
  @PanelPart()
  @Roles('BROKER')
  lentProjects(@CurrentMember() member: AuthMember, @Query() page: ListQuery): Promise<ListPage<LentProject>> {
    return this.agreements.lentProjects(member, page);
  }

  /** Which units of the project are free now, for the broker who has it. */
  @Get('agreements/:id/units')
  @PanelPart()
  @Roles('BROKER')
  lentUnits(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() query: UnitsQuery): Promise<ListPage<LentUnit>> {
    return this.agreements.lentUnits(member, id, query);
  }

  @Get('agreements/:id')
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<AgreementFull> {
    return this.agreements.one(member, id);
  }

  /** An owner asks a broker, a developer for his land; a broker gives his property to another broker. */
  @Post('agreements')
  @PanelPart()
  @Roles('CUSTOMER', 'BROKER', 'DEVELOPER')
  @Idempotent()
  send(@CurrentMember() member: AuthMember, @Body() body: SendBody): Promise<{ id: string }> {
    return this.agreements.send(member, body);
  }

  /** What a customer looks for, to another broker (V4-2; Phase 5.8). */
  @Post('broker/needs')
  @PublicWords()
  @Feature('customers')
  @Roles('BROKER')
  @Idempotent()
  sendNeed(@CurrentMember() member: AuthMember, @Body() body: NeedBody): Promise<{ id: string }> {
    return this.needs.send(member, body);
  }

  @Get('broker/needs/:customerId')
  @Feature('customers')
  @Roles('BROKER')
  needsOf(@CurrentMember() member: AuthMember, @Param('customerId', ParseUUIDPipe) customerId: string): Promise<{ items: NeedLine[] }> {
    return this.needs.of(member, customerId);
  }

  @Post('agreements/:id/accept')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  accept(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { no, ticks }: AcceptBody): Promise<{ sent: Sent | null; listingId: string | null }> {
    return this.agreements.accept(member, id, no, ticks);
  }

  @Post('agreements/:id/counter')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async counter(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { no, terms, ticks }: CounterBody): Promise<void> {
    await this.agreements.counter(member, id, no, terms, ticks);
  }

  @Post('agreements/:id/reject')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async reject(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { no, note }: RejectBody): Promise<void> {
    await this.agreements.reject(member, id, no, note || null);
  }

  @Post('agreements/:id/withdraw')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async withdraw(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { no }: NoBody): Promise<void> {
    await this.agreements.withdraw(member, id, no);
  }

  @Post('agreements/:id/end')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async end(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: EndBody): Promise<void> {
    await this.agreements.end(member, id, reason);
  }

  /** "Deal done" and "commission received" between two brokers (V3-8): only a record. */
  @Post('agreements/:id/mark')
  @Roles('BROKER')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async mark(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { what }: MarkBody): Promise<void> {
    await this.agreements.mark(member, id, what);
  }

  @Get('brokers')
  @PanelPart()
  @Roles('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER')
  choose(@CurrentMember() member: AuthMember, @Query() { listingId = '', customerId, projectId, ...rest }: BrokersQuery): Promise<BrokerPage> {
    return this.brokers.list(member, projectId ? { projectId } : customerId ? { customerId } : { listingId }, rest);
  }

  @Get('helping')
  @Feature('listings')
  @Roles('CUSTOMER')
  asked(@CurrentMember() member: AuthMember): Promise<HelpAsked[]> {
    return this.helping.asked(member);
  }

  @Post('helping')
  @Feature('listings')
  @Roles('CUSTOMER')
  @Idempotent()
  ask(@CurrentMember() member: AuthMember): Promise<{ code: string }> {
    return this.helping.ask(member);
  }

  @Post('helping/:id/stop')
  @Feature('listings')
  @Roles('CUSTOMER')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async stop(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.helping.stop(member, id);
  }

  @Get('helping/:code')
  @Feature('listings')
  @Roles('CUSTOMER', 'BROKER')
  look(@CurrentMember() member: AuthMember, @Param() { code }: CodeParam): Promise<HelpOffer> {
    return this.helping.look(member, code);
  }

  /** The first tap of the helper: a draft for the owner of this link. */
  @Post('helping/:code/start')
  @Feature('listings')
  @Roles('CUSTOMER', 'BROKER')
  @Idempotent()
  start(@CurrentMember() member: AuthMember, @Param() { code }: CodeParam, @Body() body: StartBody): Promise<{ id: string }> {
    return this.helping.start(member, code, body);
  }

  @Post('my-listings/:id/to-owner')
  @Feature('listings')
  @Roles('CUSTOMER', 'BROKER')
  @Idempotent()
  toOwner(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { ticks }: TicksOnly): Promise<{ id: string }> {
    return this.agreements.sendToOwner(member, id, ticks);
  }
}
