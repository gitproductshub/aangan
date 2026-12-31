import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { DOWNLOAD_KINDS, type DownloadKind } from '@aangan/validation';
import { IsIn, IsOptional } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText, IsDay, IsReason } from '../common/validators.js';
import { type DownloadChoice, type DownloadCount, type DownloadRows, DownloadService } from './download.service.js';
import { MEMBER_ROLES, type MemberRole } from './members.service.js';

class DownloadQuery implements DownloadChoice {
  @IsIn(DOWNLOAD_KINDS)
  what!: DownloadKind;

  @IsDay()
  from!: string;

  @IsDay()
  to!: string;

  @IsOptional()
  @IsIn(MEMBER_ROLES)
  role?: MemberRole;
}
class DownloadBody extends DownloadQuery {
  @CleanText()
  @IsReason()
  reason!: string;
}
class DownloadCountResponse implements DownloadCount {
  count!: number;
  most!: number;
}

/** Super Admin > Settings > "Download data" (P1 "Data export (Excel / PDF)"; Phase 10.14). Staff have no right for it. */
@ApiTags('admin')
@Controller('admin/download')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class DownloadController {
  constructor(private readonly download: DownloadService) {}

  @Get()
  @ApiOkResponse({ type: DownloadCountResponse })
  count(@CurrentMember() admin: AuthMember, @Query() choice: DownloadQuery): Promise<DownloadCount> {
    return this.download.count(admin, choice);
  }

  /** Not idempotent: the answer holds names and numbers and is never kept. */
  @Post()
  @HttpCode(HttpStatus.OK)
  rows(@CurrentMember() admin: AuthMember, @Body() { reason, ...choice }: DownloadBody): Promise<{ rows: DownloadRows[DownloadKind] }> {
    return this.download.rows(admin, choice, reason);
  }
}
