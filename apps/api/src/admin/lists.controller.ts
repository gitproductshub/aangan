import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { LIST_KINDS, type ListKind } from '@aangan/validation';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsEntryName } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type EntryNames, type ListEntryView, ListsService } from './lists.service.js';

class ListsQuery extends ListQuery {
  @IsIn(LIST_KINDS)
  kind!: ListKind;

  /** Areas: of this city. */
  @IsOptional()
  @IsUUID()
  parentId?: string;
}
class NamesBody implements EntryNames {
  @CleanText()
  @IsEntryName()
  en!: string;

  @IsOptional()
  @CleanText()
  @IsEntryName()
  hi?: string;

  @IsOptional()
  @CleanText()
  @IsEntryName()
  gu?: string;
}
class NewEntryBody extends NamesBody {
  @IsIn(LIST_KINDS)
  kind!: ListKind;

  @IsOptional()
  @IsUUID()
  parentId?: string;
}
class ListEntryResponse implements ListEntryView {
  id!: string;
  kind!: ListKind;
  en!: string;
  hi!: string | null;
  gu!: string | null;
  shown!: boolean;
  areas!: number;
}
class ListEntriesResponse implements ListPage<ListEntryView> {
  items!: ListEntryResponse[];
  nextCursor!: string | null;
  total!: number;
}

/** Super Admin > Settings > Categories and cities (P1 Master data, V3-1; Phase 2.6). */
@ApiTags('admin')
@Controller('admin/lists')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class ListsController {
  constructor(private readonly lists: ListsService) {}

  @Get()
  @ApiOkResponse({ type: ListEntriesResponse })
  list(@CurrentMember() admin: AuthMember, @Query() query: ListsQuery): Promise<ListPage<ListEntryView>> {
    return this.lists.list(admin, query);
  }

  @Get(':id')
  @ApiOkResponse({ type: ListEntryResponse })
  one(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<ListEntryView> {
    return this.lists.one(admin, id);
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async add(@CurrentMember() admin: AuthMember, @Body() body: NewEntryBody): Promise<void> {
    await this.lists.add(admin, body);
  }

  @Post(':id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async rename(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: NamesBody): Promise<void> {
    await this.lists.rename(admin, id, body);
  }

  @Post(':id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.lists.show(admin, id, false);
  }

  @Post(':id/back')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async back(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.lists.show(admin, id, true);
  }
}
