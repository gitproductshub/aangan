import { Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsOptional, IsUUID } from 'class-validator';
import { PAGE_SIZES } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type DoneTogether, MemberToolsService, TOGETHER_ACTIONS, type TogetherAction } from './member-tools.service.js';
import { ReasonBody, SuspendBody } from './members.controller.js';

class LogoutBody {
  /** Only this device; left out = every device. */
  @IsOptional()
  @IsUUID()
  deviceId?: string;
}

class MergeBody extends ReasonBody {
  /** The account that is closed; the one in the address stays. */
  @IsUUID()
  otherId!: string;
}

/** At most one full page of the list (100). */
class TogetherBody extends SuspendBody {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(Math.max(...PAGE_SIZES))
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  ids!: string[];

  @IsIn(TOGETHER_ACTIONS)
  action!: TogetherAction;
}

class DoneTogetherResponse implements DoneTogether {
  done!: number;
  skipped!: number;
}

/**
 * Super Admin's member tools (P1 Members, V5-23; Phase 2.2). All but the logout need a reason; the big ones also a fresh
 * authenticator check (403 TWO_FACTOR_REQUIRED -> POST admin/2fa/confirm, then again).
 */
@ApiTags('admin')
@Controller('admin/members')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class MemberToolsController {
  constructor(private readonly tools: MemberToolsService) {}

  /** Bulk: not approve / suspend (`days`) / block / open again the ticked accounts. */
  @Post('together')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DoneTogetherResponse })
  together(@CurrentMember() admin: AuthMember, @Body() body: TogetherBody): Promise<DoneTogether> {
    return this.tools.together(admin, body.ids, body.action, body.reason, body.days);
  }

  @Post(':id/logout')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: LogoutBody): Promise<void> {
    await this.tools.logout(admin, id, body.deviceId);
  }

  @Post(':id/2fa-reset')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetTwoFactor(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody): Promise<void> {
    await this.tools.resetTwoFactor(admin, id, body.reason);
  }

  /** `changeId` = the email change that reserved the old email (`oldEmails` of the member). */
  @Post(':id/old-emails/:changeId/give-back')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async giveEmailBack(
    @CurrentMember() admin: AuthMember,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('changeId', ParseUUIDPipe) changeId: string,
    @Body() body: ReasonBody,
  ): Promise<void> {
    await this.tools.giveEmailBack(admin, id, changeId, body.reason);
  }

  @Post(':id/old-emails/:changeId/free')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async freeEmail(
    @CurrentMember() admin: AuthMember,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('changeId', ParseUUIDPipe) changeId: string,
    @Body() body: ReasonBody,
  ): Promise<void> {
    await this.tools.freeEmail(admin, id, changeId, body.reason);
  }

  @Post(':id/merge')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async merge(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: MergeBody): Promise<void> {
    await this.tools.merge(admin, id, body.otherId, body.reason);
  }
}
