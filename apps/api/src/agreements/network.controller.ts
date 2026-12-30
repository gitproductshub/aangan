import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsObject, IsOptional, IsString, IsUUID, MaxLength, ValidateNested } from 'class-validator';
import { LIMITS, LISTING_PURPOSES, type ListingPurpose, NETWORK_ACCESS, type NetworkAccess } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { TermsBody, TicksOnly } from './agreements.controller.js';
import type { MyNetworkLine, NetworkGlimpse, NetworkLine } from './network-view.js';
import { type Doors, NetworkService } from './network.service.js';
import { type NetworkProject, type NetworkProjectPage, ProjectOffersService, type ProjectsGlimpse } from './project-offers.service.js';

class NetworkQuery extends ListQuery {
  @IsOptional()
  @IsIn(LISTING_PURPOSES)
  purpose?: ListingPurpose;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;
}
class AccessBody {
  @IsIn(NETWORK_ACCESS)
  access!: NetworkAccess;
}
export class PutBody extends TicksOnly {
  @IsObject()
  @ValidateNested()
  @Type(() => TermsBody)
  terms!: TermsBody;

  @IsIn(NETWORK_ACCESS)
  access!: NetworkAccess;

  /** It stands on the website too. */
  @IsBoolean()
  website!: boolean;
}
class OnBody {
  @IsBoolean()
  on!: boolean;
}
class InterestedBody extends TicksOnly {
  /** What was on the screen, with its terms. */
  @IsUUID()
  offerId!: string;
}

/** The Broker Network (P4 Network, V3-9; Phase 5.7): only for brokers, and never on the website. */
@ApiTags('network')
@Controller()
@Feature('network')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BROKER')
export class NetworkController {
  constructor(
    private readonly network: NetworkService,
    private readonly projects: ProjectOffersService,
  ) {}

  @Get('network')
  list(@CurrentMember() member: AuthMember, @Query() { purpose, q, ...page }: NetworkQuery): Promise<ListPage<NetworkLine>> {
    return this.network.list(member, { purpose, q }, page);
  }

  @Get('network/glimpse')
  glimpse(@CurrentMember() member: AuthMember): Promise<NetworkGlimpse> {
    return this.network.glimpse(member);
  }

  @Get('network/mine')
  mine(@CurrentMember() member: AuthMember, @Query() page: ListQuery): Promise<ListPage<MyNetworkLine>> {
    return this.network.mine(member, page);
  }

  /** Projects that their builders give to every broker (V4-2; Phase 6.7). */
  @Get('network/projects')
  projectList(@CurrentMember() member: AuthMember, @Query() page: ListQuery): Promise<ListPage<NetworkProject>> {
    return this.projects.list(member, page);
  }

  @Get('network/projects/glimpse')
  projectGlimpse(@CurrentMember() member: AuthMember): Promise<ProjectsGlimpse> {
    return this.projects.glimpse(member);
  }

  @Get('network/projects/:id')
  project(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<NetworkProjectPage> {
    return this.projects.one(member, id);
  }

  @Post('network/projects/:id/interested')
  @Idempotent()
  projectInterested(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { offerId, ticks }: InterestedBody): Promise<{ id: string }> {
    return this.projects.interested(member, id, offerId, ticks);
  }

  @Get('network/:id')
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<NetworkLine> {
    return this.network.one(member, id);
  }

  @Post('network/:id/interested')
  @Idempotent()
  interested(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { offerId, ticks }: InterestedBody): Promise<{ id: string; active: boolean }> {
    return this.network.interested(member, id, offerId, ticks);
  }

  @Get('my-listings/:id/doors')
  doors(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<Doors> {
    return this.network.doors(member, id);
  }

  @Post('my-listings/:id/network')
  @Idempotent()
  put(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: PutBody): Promise<{ id: string }> {
    return this.network.put(member, id, body);
  }

  @Post('my-listings/:id/network/access')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async access(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { access }: AccessBody): Promise<void> {
    await this.network.access(member, id, access);
  }

  @Post('my-listings/:id/network/out')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async takeOut(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.network.takeOut(member, id);
  }

  @Post('my-listings/:id/website')
  @Feature('listings')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async website(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { on }: OnBody): Promise<void> {
    await this.network.website(member, id, on);
  }
}
