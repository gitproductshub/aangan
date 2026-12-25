import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { LIMITS, type ListKind } from '@aangan/validation';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText } from '../common/validators.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { type ListHit, type SearchHits, type SearchKind, SearchService, type TeamHit } from '../search/search.service.js';
import { InvitesResponse } from './demo.controller.js';
import { MembersResponse } from './members.controller.js';

class CountsQuery {
  /** A name, an email's start, a full phone number, a RERA number, an invite code, a category or a city. */
  @CleanText()
  @IsString()
  @MinLength(2)
  @MaxLength(LIMITS.search)
  q!: string;
}
class FindQuery extends ListQuery {
  @CleanText()
  @IsString()
  @MinLength(2)
  @MaxLength(LIMITS.search)
  q!: string;
}
class CountsResponse implements Record<SearchKind, number> {
  members!: number;
  listings!: number;
  team!: number;
  invites!: number;
  lists!: number;
}
class TeamHitResponse implements TeamHit {
  id!: string;
  fullName!: string;
  role!: AccountRole;
  email!: string;
  open!: boolean;
}
class TeamHitsResponse implements ListPage<TeamHit> {
  items!: TeamHitResponse[];
  nextCursor!: string | null;
  total!: number;
}
class ListHitResponse implements ListHit {
  id!: string;
  kind!: ListKind;
  en!: string;
  hi!: string | null;
  gu!: string | null;
  shown!: boolean;
  city!: ListHit['city'];
}
class ListHitsResponse implements ListPage<ListHit> {
  items!: ListHitResponse[];
  nextCursor!: string | null;
  total!: number;
}
type Found<K extends SearchKind> = Promise<ListPage<SearchHits[K]>>;

/** Super Admin's global search (P1 Dashboard; Phase 2.7): how many of every kind, and one page of one kind. */
@ApiTags('admin')
@Controller('admin/search')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  @ApiOkResponse({ type: CountsResponse })
  counts(@CurrentMember() admin: AuthMember, @Query() { q }: CountsQuery): Promise<Record<SearchKind, number>> {
    return this.search.counts(admin, q);
  }

  @Get('members')
  @ApiOkResponse({ type: MembersResponse })
  members(@CurrentMember() admin: AuthMember, @Query() query: FindQuery): Found<'members'> {
    return this.search.find(admin, 'members', query.q, query);
  }

  @Get('listings')
  listings(@CurrentMember() admin: AuthMember, @Query() query: FindQuery): Found<'listings'> {
    return this.search.find(admin, 'listings', query.q, query);
  }

  @Get('team')
  @ApiOkResponse({ type: TeamHitsResponse })
  team(@CurrentMember() admin: AuthMember, @Query() query: FindQuery): Found<'team'> {
    return this.search.find(admin, 'team', query.q, query);
  }

  @Get('invites')
  @ApiOkResponse({ type: InvitesResponse })
  invites(@CurrentMember() admin: AuthMember, @Query() query: FindQuery): Found<'invites'> {
    return this.search.find(admin, 'invites', query.q, query);
  }

  @Get('lists')
  @ApiOkResponse({ type: ListHitsResponse })
  lists(@CurrentMember() admin: AuthMember, @Query() query: FindQuery): Found<'lists'> {
    return this.search.find(admin, 'lists', query.q, query);
  }
}
