import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateBy, ValidateIf } from 'class-validator';
import { ENQUIRY_SIDES, ENQUIRY_STATES, type EnquirySide, type EnquiryState, isReviewText, LIMITS, type RatingPoint, ratingPoints, SETUP_KINDS } from '@aangan/validation';
import { AuthError } from '../auth/auth.errors.js';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsVisitTime } from '../common/validators.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { EnquiriesService, type EnquiryFull, type EnquiryLine } from './enquiries.service.js';
import type { EnquiryNumbers } from './waiting.js';
import { PublicWords } from '../words/public-words.decorator.js';

class AskBody {
  /** About a property ... */
  @ValidateIf((body: AskBody) => body.projectId === undefined && body.shopId === undefined)
  @IsUUID()
  listingId?: string;

  /** ... or about a project of a builder (Phase 6.5). */
  @IsOptional()
  @IsUUID()
  projectId?: string;

  /** ... or to the shop of a vendor (Phase 8.3), with what the customer needs in his own words. */
  @IsOptional()
  @IsUUID()
  shopId?: string;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.note)
  words?: string;

  /** Token from the captcha widget (V5-25: enquiry). */
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  captchaToken?: string;
}
/** The Home Setup Package (P6; Phase 8.6): one shop for each work. */
class HomeSetupBody {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SETUP_KINDS.length)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  shopIds!: string[];

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.note)
  words?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  captchaToken?: string;
}
class EnquiriesQuery extends ListQuery {
  @IsIn(ENQUIRY_SIDES)
  side!: EnquirySide;

  @IsOptional()
  @IsIn(ENQUIRY_STATES)
  status?: EnquiryState;

  @IsOptional()
  @IsUUID()
  listingId?: string;
}
class StatusBody {
  @IsIn(ENQUIRY_STATES)
  status!: EnquiryState;
}
/** Empty = none. */
class TextBody {
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.note)
  text!: string;
}
class VisitBody {
  @IsVisitTime()
  at!: string;
}
class AnswerBody {
  /** The time that was on the screen: another one was proposed meanwhile = nothing happens. */
  @IsString()
  @MaxLength(30)
  at!: string;

  @IsBoolean()
  yes!: boolean;
}
class RateBody {
  @IsInt()
  @Min(1)
  @Max(5)
  stars!: number;

  @IsIn([true, false].flatMap((shop) => [...ratingPoints(5, shop), ...ratingPoints(1, shop)]), { each: true })
  @ArrayMaxSize(3)
  points!: RatingPoint[];

  /** Of a shop: his own words, for everybody once Aangan has looked at them (Phase 10.10). */
  @IsOptional()
  @CleanText()
  @ValidateBy({ name: 'review', validator: { validate: isReviewText, defaultMessage: () => 'words' } })
  words?: string;
}

/** Who may ask the shop of a vendor: everybody but a vendor (owner, 29/12/2026). Of a builder's company only the owner (RolesGuard). */
const SHOP_ASKERS: AccountRole[] = ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER'];
const BOTH_SIDES: AccountRole[] = [...SHOP_ASKERS, 'VENDOR'];

/** Enquiries of both sides: customers, and a broker about the properties that owners gave him (Phase 3.9), a developer about land (Phase 7.8), a vendor from who asked his shop (Phase 8.3); a builder only what he asked such a shop himself (Phase 8.9). */
@ApiTags('enquiries')
@Controller('enquiries')
@Feature('enquiries')
@UseGuards(SessionGuard, RolesGuard)
@Roles('CUSTOMER', 'BROKER', 'DEVELOPER', 'VENDOR')
export class EnquiriesController {
  constructor(private readonly enquiries: EnquiriesService) {}

  /** Call / WhatsApp / visit: after this both see each other's name and number (V3-4). */
  @Post()
  @Roles('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  ask(@CurrentMember() member: AuthMember, @Body() { listingId, projectId, shopId, words, captchaToken }: AskBody): Promise<EnquiryFull> {
    // About a project asks its buyer; a developer who wants to build together has his own way (partners). A shop is asked by whoever needs its work (Phase 8.9).
    const may: AccountRole[] = shopId ? SHOP_ASKERS : projectId ? ['CUSTOMER'] : ['CUSTOMER', 'DEVELOPER'];
    if (!may.includes(member.role)) throw new AuthError('NOT_ALLOWED', HttpStatus.FORBIDDEN);
    if (shopId) return this.enquiries.askShop(member, shopId, words || null, captchaToken);
    return projectId ? this.enquiries.askProject(member, projectId, captchaToken) : this.enquiries.ask(member, listingId ?? '', captchaToken);
  }

  /** One enquiry to each of these shops at once; all of them or none. */
  @Post('home-setup')
  @Feature('homeSetup')
  @Roles('CUSTOMER')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  homeSetup(@CurrentMember() member: AuthMember, @Body() { shopIds, words, captchaToken }: HomeSetupBody): Promise<EnquiryFull[]> {
    return this.enquiries.askShops(member, shopIds, words || null, captchaToken);
  }

  @Get()
  @Roles(...BOTH_SIDES)
  list(@CurrentMember() member: AuthMember, @Query() { side, status, listingId, ...page }: EnquiriesQuery): Promise<ListPage<EnquiryLine>> {
    return this.enquiries.list(member, { side, status, listingId }, page);
  }

  @Get('numbers')
  @Roles(...BOTH_SIDES)
  numbers(@CurrentMember() member: AuthMember): Promise<EnquiryNumbers> {
    return this.enquiries.numbers(member);
  }

  /** Did he ask about this project already? */
  @Get('of-project/:id')
  @Roles('CUSTOMER')
  ofProject(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ id: string | null }> {
    return this.enquiries.before(member, { projectId: id });
  }

  /** The same for the shop of a vendor. */
  @Get('of-shop/:id')
  @Roles(...SHOP_ASKERS)
  ofShop(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ id: string | null }> {
    return this.enquiries.before(member, { shopId: id });
  }

  /** The builder's words stand beside the number of the company; he writes them, not his team. */
  @Get('auto-reply')
  @Roles(...BOTH_SIDES)
  autoReply(@CurrentMember() member: AuthMember): Promise<{ text: string | null }> {
    return this.enquiries.autoReply(member);
  }

  @Post('auto-reply')
  @PublicWords()
  @Roles(...BOTH_SIDES)
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async setAutoReply(@CurrentMember() member: AuthMember, @Body() { text }: TextBody): Promise<void> {
    await this.enquiries.setAutoReply(member, text);
  }

  @Get(':id')
  @Roles(...BOTH_SIDES)
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<EnquiryFull> {
    return this.enquiries.one(member, id);
  }

  @Post(':id/opened')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async opened(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.enquiries.opened(member, id);
  }

  @Post(':id/status')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async status(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { status }: StatusBody): Promise<void> {
    await this.enquiries.setStatus(member, id, status);
  }

  @Post(':id/note')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async note(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { text }: TextBody): Promise<void> {
    await this.enquiries.setNote(member, id, text);
  }

  @Post(':id/visit')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async visit(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { at }: VisitBody): Promise<void> {
    await this.enquiries.propose(member, id, new Date(at));
  }

  @Post(':id/visit/answer')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async answer(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { at, yes }: AnswerBody): Promise<void> {
    await this.enquiries.answer(member, id, new Date(at), yes);
  }

  /** Only the one who asked (Common p3 "Rating", P6 "Rating and review"). */
  @Post(':id/rating')
  @PublicWords()
  @Roles(...SHOP_ASKERS)
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async rate(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { stars, points, words }: RateBody): Promise<void> {
    await this.enquiries.rate(member, id, stars, points, words ?? null);
  }
}
