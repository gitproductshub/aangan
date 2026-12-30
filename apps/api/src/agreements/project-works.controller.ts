import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { LIMITS } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { TermsBody, TicksOnly } from './agreements.controller.js';
import type { WithBroker } from './agreements.service.js';
import { MOST_PAGES } from './brokers.service.js';
import { ProjectWorksService, type VendorPage } from './project-works.service.js';

class VendorsQuery {
  @IsOptional()
  @CleanText()
  @IsString()
  @MinLength(2)
  @MaxLength(LIMITS.search)
  q?: string;

  /** One of Super Admin's kinds of work. */
  @IsOptional()
  @IsUUID()
  category?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MOST_PAGES - 1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  seed?: number;
}
class WorkBody extends TicksOnly {
  @IsString()
  @MaxLength(200)
  pick!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => TermsBody)
  terms!: TermsBody;
}

/** The work on a project to a vendor, of a builder (V4-2, P6; Phase 6.8) or a developer (Phase 8.5). No @Team: only the owner of the company signs for it. */
@ApiTags('agreements')
@Controller('builder/projects/:id/vendors')
@Feature('vendors')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BUILDER', 'DEVELOPER')
export class ProjectWorksController {
  constructor(private readonly works: ProjectWorksService) {}

  @Get()
  of(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ items: WithBroker[] }> {
    return this.works.of(member, id);
  }

  @Get('choose')
  choose(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() query: VendorsQuery): Promise<VendorPage> {
    return this.works.vendors(member, id, query);
  }

  @Post()
  @Idempotent()
  send(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: WorkBody): Promise<{ id: string }> {
    return this.works.send(member, id, body);
  }
}
