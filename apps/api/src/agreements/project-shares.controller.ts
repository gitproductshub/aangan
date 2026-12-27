import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsObject, IsString, IsUUID, MaxLength, ValidateIf, ValidateNested } from 'class-validator';
import { UNITS } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { TermsBody, TicksOnly } from './agreements.controller.js';
import type { WithBroker } from './agreements.service.js';
import { ProjectSharesService, type ToShare } from './project-shares.service.js';

class ShareBody extends TicksOnly {
  /** null = the whole project. */
  @ValidateIf((_, value) => value !== null)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(UNITS.project)
  @IsUUID(undefined, { each: true })
  unitIds!: string[] | null;

  @IsString()
  @MaxLength(200)
  pick!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => TermsBody)
  terms!: TermsBody;
}

/** A project of a builder to a broker (P2 Broker ko Project Share; Phase 6.6). No @Team: only the owner of the company signs for it. */
@ApiTags('agreements')
@Controller('builder/projects/:id')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BUILDER')
export class ProjectSharesController {
  constructor(private readonly shares: ProjectSharesService) {}

  @Get('to-share')
  toShare(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<ToShare> {
    return this.shares.toShare(member, id);
  }

  @Get('brokers')
  brokers(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ items: WithBroker[] }> {
    return this.shares.of(member, id);
  }

  @Post('brokers')
  @Idempotent()
  send(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ShareBody): Promise<{ id: string }> {
    return this.shares.send(member, id, body);
  }
}
