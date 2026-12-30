import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText, IsReason } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { ReasonBody } from './members.controller.js';
import { type Difference, type SettingsFile, SettingsBackService } from './settings-back.service.js';

/** The text of a settings file; much shorter than this. */
const FILE_LENGTH = 60_000;
class FileBody {
  @IsString()
  @MaxLength(FILE_LENGTH)
  file!: string;
}
class UseFileBody extends FileBody {
  @CleanText()
  @IsReason()
  reason!: string;
}

/** Super Admin: "Put it back" in the change log, and the settings as a file (P1 Master Control; Phase 10.6). */
@ApiTags('admin')
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class SettingsBackController {
  constructor(private readonly settings: SettingsBackService) {}

  @Post('audit/:id/back')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  back(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { reason }: ReasonBody): Promise<void> {
    return this.settings.back(admin, id, reason);
  }

  @Get('settings-file')
  file(@CurrentMember() admin: AuthMember): Promise<SettingsFile> {
    return this.settings.file(admin);
  }

  /** What would be another way; nothing is changed. */
  @Post('settings-file/check')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  check(@CurrentMember() admin: AuthMember, @Body() { file }: FileBody): Promise<Difference[]> {
    return this.settings.check(admin, file);
  }

  @Post('settings-file')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  use(@CurrentMember() admin: AuthMember, @Body() { file, reason }: UseFileBody): Promise<void> {
    return this.settings.use(admin, file, reason);
  }
}
