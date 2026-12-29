import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { PHONE_CHANGE_VIEWS, type PhoneChangeRow, PhoneChangeService, type PhoneChangeView, type PhoneNumbers } from '../account/phone-change.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type ListPage, QueueQuery } from '../common/list-page.js';
import type { AccountRole, AccountStatus } from '../generated/prisma/client.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { ReasonBody } from './members.controller.js';

class PhoneChangesQuery extends QueueQuery {
  /** The open ones (default) or the decided ones. */
  @IsOptional()
  @IsIn(PHONE_CHANGE_VIEWS)
  view?: PhoneChangeView;

  /** One open request alone (a line of the dashboard's to-do list). */
  @IsOptional()
  @IsUUID()
  only?: string;
}
class PhoneChangeRowResponse implements PhoneChangeRow {
  id!: string;
  fullName!: string;
  role!: AccountRole;
  status!: AccountStatus;
  city!: string | null;
  oldPhone!: string;
  newPhone!: string;
  askedAt!: string;
  otherAccount!: boolean;
  approved!: boolean | null;
  decidedAt!: string | null;
  decidedBy!: string | null;
  reason!: string | null;
}
class PhoneNumbersResponse implements PhoneNumbers {
  oldPhone!: string;
  newPhone!: string;
}
class PhoneChangesPageResponse implements ListPage<PhoneChangeRow> {
  items!: PhoneChangeRowResponse[];
  nextCursor!: string | null;
  total!: number;
}

/** Phone number changes waiting for a yes or no (owner, 18 Dec 2026; Phase 2.5): Super Admin, or staff with the right. */
@ApiTags('admin')
@Controller('admin/phone-changes')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
@OrStaffWith('members.phone')
export class PhoneChangeController {
  constructor(
    private readonly changes: PhoneChangeService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  @Get()
  @ApiOkResponse({ type: PhoneChangesPageResponse })
  list(@CurrentMember() by: AuthMember, @Query() query: PhoneChangesQuery): Promise<ListPage<PhoneChangeRow>> {
    return this.changes.list(by, query);
  }

  /** The full numbers for staff, who see them short; written down. */
  @Post(':id/number')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: PhoneNumbersResponse })
  numbers(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<PhoneNumbers> {
    return this.changes.numbers(by, id);
  }

  @Post(':id/approve')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async approve(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.twoFactor.requireFresh(by);
    await this.changes.approve(by, id);
  }

  /** The member reads the reason. */
  @Post(':id/refuse')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async refuse(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.changes.refuse(by, id, body.reason);
  }
}
