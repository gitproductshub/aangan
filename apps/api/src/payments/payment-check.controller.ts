import type { ServerResponse } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseEnumPipe, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { LIMITS } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText } from '../common/validators.js';
import { FILE_SIZES, type FileSize } from '../files/file-links.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { answerWithFile } from '../tickets/my-tickets.controller.js';
import { type CheckRow, PaymentCheckService } from './payment-check.service.js';
import { PAY_SHOWS, type PaymentFull, type PaymentLine, PaymentListService, type PaymentNumbers, type PayShow } from './payment-list.service.js';

class CheckQuery extends ListQuery {
  /** Only those of the test accounts. */
  @IsOptional()
  @IsIn(['1'])
  test?: '1';
}
class PaymentsQuery extends CheckQuery {
  @IsOptional()
  @IsIn(PAY_SHOWS)
  show?: PayShow;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;
}
class NumbersQuery {
  @IsOptional()
  @IsIn(['1'])
  test?: '1';
}

/**
 * Payments and bills (P1, P7 "Finance Manager"; Phase 11.7) and the "UPI check" (V5-18; Phase 11.5): Super Admin, and staff with "See payments and
 * bills". The method, the keys and the prices are never here: `AdminPaymentController` and the plans stay with Super Admin.
 */
@ApiTags('admin')
@Controller('admin/payments')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
@OrStaffWith('finance.view')
export class PaymentCheckController {
  constructor(
    private readonly check: PaymentCheckService,
    private readonly payments: PaymentListService,
  ) {}

  @Get()
  all(@CurrentMember() admin: AuthMember, @Query() { test, ...query }: PaymentsQuery): Promise<ListPage<PaymentLine>> {
    return this.payments.list(admin, { ...query, test: test === '1' });
  }

  @Get('numbers')
  numbers(@CurrentMember() admin: AuthMember, @Query() { test }: NumbersQuery): Promise<PaymentNumbers> {
    return this.payments.numbers(admin, test === '1');
  }

  @Get('check')
  list(@CurrentMember() admin: AuthMember, @Query() { test, ...query }: CheckQuery): Promise<ListPage<CheckRow>> {
    return this.check.list(admin, { ...query, test: test === '1' });
  }

  @Get('waiting')
  async waiting(@CurrentMember() admin: AuthMember): Promise<{ waiting: number }> {
    return { waiting: await this.check.waiting(admin) };
  }

  @Get(':id')
  one(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<PaymentFull> {
    return this.payments.one(admin, id);
  }

  @Get(':id/photo/:size')
  async photo(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('size', new ParseEnumPipe(FILE_SIZES)) size: FileSize, @Res() res: ServerResponse): Promise<void> {
    const { id: photo, ...file } = await this.check.photo(admin, id, size);
    answerWithFile(res, photo, file);
  }

  @Post(':id/found')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  found(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.check.found(admin, id);
  }

  /** The member reads the reason. */
  @Post(':id/not-found')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  notFound(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    return this.check.notFound(admin, id, body.reason);
  }
}
