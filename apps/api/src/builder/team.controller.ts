import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { TEAM_ROLES, type TeamRole } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard, Team } from '../auth/roles.guard.js';
import { AlwaysOn, Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsAanganEmail, IsFullName, Trim } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type NewTeamMember, type TeamLine, type TeamOffer, TeamService } from './team.service.js';

class RoleBody {
  @IsIn(TEAM_ROLES)
  role!: TeamRole;
}
class NewMemberBody extends RoleBody implements NewTeamMember {
  @CleanText()
  @IsFullName()
  name!: string;

  @Trim()
  @IsAanganEmail()
  email!: string;
}

/** The team of the own company (P2 "Team users"; Phase 6.4): the owner and his managers. Sales never sees it. */
@ApiTags('builder')
@Controller('builder/team')
@Feature('team')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BUILDER')
@Team('MANAGER')
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Get()
  list(@CurrentMember() member: AuthMember, @Query() query: ListQuery): Promise<ListPage<TeamLine>> {
    return this.team.list(member, query);
  }

  @Post()
  @Idempotent()
  add(@CurrentMember() member: AuthMember, @Body() body: NewMemberBody): Promise<{ sent: boolean }> {
    return this.team.add(member, body);
  }

  /** For somebody who is in no team now: the invites that wait for him. */
  @Get('offers')
  @AlwaysOn()
  @Team('OUT')
  offers(@CurrentMember() member: AuthMember): Promise<TeamOffer[]> {
    return this.team.offers(member);
  }

  @Post('offers/:id/join')
  @AlwaysOn()
  @Team('OUT')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async join(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.team.join(member, id);
  }

  @Post(':id/again')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  again(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ sent: boolean }> {
    return this.team.again(member, id);
  }

  @Post(':id/role')
  @Team()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async role(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: RoleBody): Promise<void> {
    await this.team.changeRole(member, id, body.role);
  }

  @Post(':id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.team.remove(member, id);
  }
}
