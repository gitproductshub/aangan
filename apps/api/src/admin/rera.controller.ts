import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { RERA_VIEWS, type ReraRow, ReraService, type ReraView } from '../account/rera.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type ListPage, QueueQuery } from '../common/list-page.js';
import type { AccountRole, AccountStatus } from '../generated/prisma/client.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { ReasonBody } from './members.controller.js';

export class ReraQuery extends QueueQuery {
  /** The open ones (default) or the decided ones. */
  @IsOptional()
  @IsIn(RERA_VIEWS)
  view?: ReraView;

  /** One open request alone (a line of the dashboard's to-do list). */
  @IsOptional()
  @IsUUID()
  only?: string;
}
export class ReraRowResponse implements ReraRow {
  id!: string;
  fullName!: string;
  role!: AccountRole;
  status!: AccountStatus;
  city!: string | null;
  number!: string;
  askedAt!: string;
  otherAccount!: boolean;
  outcome!: ReraRow['outcome'];
  decidedAt!: string | null;
  decidedBy!: string | null;
  reason!: string | null;
  canGiveAgain!: boolean;
  shop!: ReraRow['shop'];
}
export class ReraPageResponse implements ListPage<ReraRow> {
  items!: ReraRowResponse[];
  nextCursor!: string | null;
  total!: number;
}

/** RERA numbers to check (P1 Members, P7 Verification; Phase 2.6): Super Admin, or staff with the right. */
@ApiTags('admin')
@Controller('admin/rera')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
@OrStaffWith('verify.rera')
export class ReraController {
  constructor(
    private readonly rera: ReraService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  @Get()
  @ApiOkResponse({ type: ReraPageResponse })
  list(@CurrentMember() by: AuthMember, @Query() query: ReraQuery): Promise<ListPage<ReraRow>> {
    return this.rera.list(by, query);
  }

  @Post(':id/approve')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async approve(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.twoFactor.requireFresh(by);
    await this.rera.approve(by, id);
  }

  /** The member reads the reason. */
  @Post(':id/refuse')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async refuse(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.rera.refuse(by, id, body.reason, 'WAITING');
  }

  /** The badge was given by mistake, or the number is not valid any more. */
  @Post(':id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.twoFactor.requireFresh(by);
    await this.rera.refuse(by, id, body.reason, 'VERIFIED');
  }

  /** Taken away by mistake: the badge comes back, the member does not have to send the number again. */
  @Post(':id/again')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async again(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.twoFactor.requireFresh(by);
    await this.rera.giveAgain(by, id);
  }
}
