import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { type ReraRow, ReraService } from '../account/rera.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import type { ListPage } from '../common/list-page.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { ReasonBody } from './members.controller.js';
import { ReraPageResponse, ReraQuery } from './rera.controller.js';

class ShopsQuery extends ReraQuery {
  /** Only those of the test accounts. */
  @IsOptional()
  @IsIn(['1'])
  test?: '1';
}

class ShopPhoneResponse {
  phone!: string;
}

/** Shops of vendors that ask for the "Verified" badge (P6; Phase 8.4): the same steps as for a RERA number; Super Admin, or staff with the right (Phase 9.1). */
@ApiTags('admin')
@Controller('admin/shops')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
@OrStaffWith('verify.vendor')
export class ShopsController {
  constructor(
    private readonly badges: ReraService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  @Get()
  @ApiOkResponse({ type: ReraPageResponse })
  list(@CurrentMember() by: AuthMember, @Query() { test, ...query }: ShopsQuery): Promise<ListPage<ReraRow>> {
    return this.badges.list(by, { ...query, test: test === '1' }, 'SHOP');
  }

  /** The full number for staff, who see it short; written down. */
  @Post(':id/number')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: ShopPhoneResponse })
  phone(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<ShopPhoneResponse> {
    return this.badges.shopPhone(by, id);
  }

  @Post(':id/approve')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async approve(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.twoFactor.requireFresh(by);
    await this.badges.approve(by, id, 'SHOP');
  }

  /** The vendor reads the reason. */
  @Post(':id/refuse')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async refuse(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.badges.refuse(by, id, body.reason, 'WAITING', 'SHOP');
  }

  @Post(':id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.twoFactor.requireFresh(by);
    await this.badges.refuse(by, id, body.reason, 'VERIFIED', 'SHOP');
  }

  @Post(':id/again')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async again(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.twoFactor.requireFresh(by);
    await this.badges.giveAgain(by, id, 'SHOP');
  }
}
