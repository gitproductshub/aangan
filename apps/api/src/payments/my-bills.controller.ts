import type { IncomingMessage, ServerResponse } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseEnumPipe, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PAID_PLACES, type PaidPlace, PLAN_ROLES, PLAN_TIERS, type PlanTier } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { AlwaysOn } from '../features/feature.decorator.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { FILE_SIZES, type FileSize } from '../files/file-links.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { answerWithFile } from '../tickets/my-tickets.controller.js';
import type { PaidLine } from './bill-paper.js';
import { BillsService, type MyBillFull, type PayNow } from './bills.service.js';

class ChooseBody {
  @IsIn(PLAN_TIERS)
  tier!: PlanTier;
}
/** `ref`: the property, the project or the ad. */
class PlaceBody {
  @IsIn(PAID_PLACES)
  what!: PaidPlace;

  /** Without it: his shop, or he himself as a broker. */
  @IsOptional()
  @IsUUID()
  ref?: string;
}
class SentBody {
  @IsString()
  @MaxLength(20)
  utr!: string;
}

/** "Payment for the plan" (V5-17/18; Phase 11.4): the member himself, in a builder's company only the owner. Works also when his demo is over. */
@ApiTags('plan')
@Controller('my-bills')
@UseGuards(SessionGuard, RolesGuard)
@Roles(...PLAN_ROLES)
@AlwaysOn()
export class MyBillsController {
  constructor(private readonly bills: BillsService) {}

  @Get()
  list(@CurrentMember() member: AuthMember, @Query() query: ListQuery): Promise<ListPage<PaidLine>> {
    return this.bills.list(member, query);
  }

  @Get('now')
  now(@CurrentMember() member: AuthMember): Promise<PayNow> {
    return this.bills.now(member);
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  open(@CurrentMember() member: AuthMember, @Body() { tier }: ChooseBody): Promise<{ id: string }> {
    return this.bills.open(member, tier);
  }

  /** A paid place (Phase 11.9). */
  @Post('place')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  openPlace(@CurrentMember() member: AuthMember, @Body() { what, ref }: PlaceBody): Promise<{ id: string }> {
    return this.bills.openPlace(member, what, ref ?? member.userId);
  }

  @Get(':id')
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<MyBillFull> {
    return this.bills.one(member, id);
  }

  @Post(':id/sent')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  sent(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { utr }: SentBody): Promise<void> {
    return this.bills.sent(member, id, utr);
  }

  /** The page of Razorpay or Cashfree for this bill. */
  @Post(':id/page')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  page(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ url: string }> {
    return this.bills.page(member, id);
  }
  @Post(':id/look')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  look(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.bills.look(member, id);
  }

  /** The request body is the picture itself. */
  @Post(':id/photo')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.NO_CONTENT)
  addPhoto(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Req() req: IncomingMessage): Promise<void> {
    return this.bills.addPhoto(member, id, req);
  }

  @Get(':id/photo/:size')
  async photo(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('size', new ParseEnumPipe(FILE_SIZES)) size: FileSize, @Res() res: ServerResponse): Promise<void> {
    const { id: photo, ...file } = await this.bills.photo(member, id, size);
    answerWithFile(res, photo, file);
  }
}
