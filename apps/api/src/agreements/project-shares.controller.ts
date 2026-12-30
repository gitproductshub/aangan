import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsObject, IsString, IsUUID, MaxLength, ValidateIf, ValidateNested } from 'class-validator';
import { UNITS } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { TermsBody, TicksOnly } from './agreements.controller.js';
import { ProjectOffersService } from './project-offers.service.js';
import { type ProjectBrokers, ProjectSharesService, type ToShare } from './project-shares.service.js';

class OpenBody extends TicksOnly {
  /** null = the whole project. */
  @ValidateIf((_, value) => value !== null)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(UNITS.project)
  @IsUUID(undefined, { each: true })
  unitIds!: string[] | null;

  @IsObject()
  @ValidateNested()
  @Type(() => TermsBody)
  terms!: TermsBody;
}
class ShareBody extends OpenBody {
  @IsString()
  @MaxLength(200)
  pick!: string;
}

/** A project of a builder or a developer to a broker (P2 Broker ko Project Share; Phase 6.6, 7.10). No @Team: only the owner of the company signs for it. */
@ApiTags('agreements')
@Controller('builder/projects/:id')
@Feature('brokers')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BUILDER', 'DEVELOPER')
export class ProjectSharesController {
  constructor(
    private readonly shares: ProjectSharesService,
    private readonly offers: ProjectOffersService,
  ) {}

  @Get('to-share')
  toShare(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<ToShare> {
    return this.shares.toShare(member, id);
  }

  @Get('brokers')
  brokers(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<ProjectBrokers> {
    return this.shares.of(member, id);
  }

  @Post('brokers')
  @Idempotent()
  send(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ShareBody): Promise<{ id: string }> {
    return this.shares.send(member, id, body);
  }

  /** For every broker, on terms that stay (V4-2; Phase 6.7, of a developer 8.5). */
  @Post('open')
  @Idempotent()
  open(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: OpenBody): Promise<{ id: string }> {
    return this.offers.open(member, id, body);
  }

  @Post('open/out')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async close(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.offers.close(member, id);
  }
}
