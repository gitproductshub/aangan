import type { IncomingMessage, ServerResponse } from 'node:http';
import { Controller, Get, HttpCode, HttpStatus, Param, ParseEnumPipe, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Matches } from 'class-validator';
import { LOCKER_PAPERS, type LockerPaper } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type AdminDoorLine, DOOR_SHOWS, type DoorLine, type DoorShow, LOCKER_FILE_KINDS, type LockerFileKind, type LockerFileLine, type LockerPageView, LockerService, type LookLine, type MyDoor } from './locker.service.js';

class AddQuery {
  @IsIn(LOCKER_PAPERS)
  paper!: LockerPaper;

  @IsIn(LOCKER_FILE_KINDS)
  kind!: LockerFileKind;
}
class OpenQuery {
  @Type(() => Number)
  @IsInt()
  until!: number;

  @Matches(/^[\w-]{20,128}$/)
  sig!: string;
}
class QueueQuery extends ListQuery {
  @IsOptional()
  @IsIn(DOOR_SHOWS)
  show?: DoorShow;

  /** Those of the test accounts ("Switch panel"). */
  @IsOptional()
  @IsIn(['1'])
  test?: '1';

  @IsOptional()
  @IsUUID()
  only?: string;

  @IsOptional()
  @IsIn(['1'])
  late?: '1';
}
const DEVELOPER_STEP = { yes: 'AGREED', no: 'REFUSED', close: 'CLOSED' } as const;
const ADMIN_STEP = { open: 'OPEN', refuse: 'REFUSED', close: 'CLOSED' } as const;
const stepOf = <T extends Record<string, string>>(steps: T) => new ParseEnumPipe(Object.fromEntries(Object.keys(steps).map((k) => [k, k])));

/** The papers of a project (P3 Document locker; Phase 7.6), and who may see them: only his own projects. */
@ApiTags('developer')
@Controller('developer/projects/:id/locker')
@UseGuards(SessionGuard, RolesGuard)
@Roles('DEVELOPER')
export class DeveloperLockerController {
  constructor(private readonly locker: LockerService) {}

  @Get()
  files(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<LockerFileLine[]> {
    return this.locker.files(member, id);
  }

  /** The request body is the file itself. */
  @Post()
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.OK)
  add(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() { paper, kind }: AddQuery, @Req() req: IncomingMessage): Promise<{ id: string }> {
    return this.locker.add(member, id, paper, kind, req);
  }

  @Get('doors')
  doors(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() page: ListQuery): Promise<ListPage<DoorLine>> {
    return this.locker.doors(member, id, page);
  }

  @Get('looks')
  looks(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() page: ListQuery): Promise<ListPage<LookLine>> {
    return this.locker.looks(member, id, page);
  }
}

@ApiTags('developer')
@Controller('developer/locker')
@UseGuards(SessionGuard, RolesGuard)
@Roles('DEVELOPER')
export class DeveloperLockerFilesController {
  constructor(private readonly locker: LockerService) {}

  /** Who asked to see papers, of all his projects (Phase 7.8). */
  @Get('doors')
  doors(@CurrentMember() member: AuthMember, @Query() page: ListQuery): Promise<ListPage<DoorLine>> {
    return this.locker.doors(member, null, page);
  }

  @Post('files/:id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.locker.remove(member, id);
  }

  @Post('files/:id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.locker.restore(member, id);
  }

  @Post('doors/:id/:step')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async decide(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('step', stepOf(DEVELOPER_STEP)) step: keyof typeof DEVELOPER_STEP): Promise<void> {
    await this.locker.step(member, id, DEVELOPER_STEP[step]);
  }
}

/** Whoever wants to see the papers: ask, see where it stands, open. Every member; Super Admin opens a paper here too (staff gets none). */
@ApiTags('locker')
@Controller('locker')
@UseGuards(SessionGuard, RolesGuard)
@Roles('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR')
export class LockerController {
  constructor(private readonly locker: LockerService) {}

  @Get()
  list(@CurrentMember() member: AuthMember, @Query() page: ListQuery): Promise<ListPage<MyDoor>> {
    return this.locker.myDoors(member, page);
  }

  @Get('projects/:id')
  mine(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<LockerPageView> {
    return this.locker.mine(member, id);
  }

  @Post('projects/:id/ask')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async ask(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.locker.ask(member, id);
  }

  @Post('doors/:id/close')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async close(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.locker.step(member, id, 'CLOSED');
  }

  @Get('files/:id/link')
  @Roles('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR', 'SUPER_ADMIN')
  link(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ url: string; until: string }> {
    return this.locker.link(member, id);
  }

  /** Kept nowhere on the way or in the browser. */
  @Get('open/:id')
  @Roles('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR', 'SUPER_ADMIN')
  async open(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() { until, sig }: OpenQuery, @Res() res: ServerResponse): Promise<void> {
    const { type, file } = await this.locker.open(member, id, until, sig);
    res.setHeader('Content-Type', type);
    res.setHeader('Content-Length', file.length);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `inline; filename="aangan-${id.slice(-8)}.${type === 'application/pdf' ? 'pdf' : 'webp'}"`);
    res.end(file);
  }
}

/** Super Admin verifies who sees the papers (P3 "only admin-verified"). Never staff. Opening asks for the authenticator code, as every other verifying. */
@ApiTags('admin')
@Controller('admin/locker')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AdminLockerController {
  constructor(
    private readonly locker: LockerService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  @Get()
  list(@CurrentMember() admin: AuthMember, @Query() { show, test, only, late, ...page }: QueueQuery): Promise<ListPage<AdminDoorLine>> {
    return this.locker.queue(admin, { show, test, only, late }, page);
  }

  @Get('projects/:id/files')
  files(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<LockerFileLine[]> {
    return this.locker.files(admin, id);
  }

  @Get('projects/:id/looks')
  looks(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() page: ListQuery): Promise<ListPage<LookLine>> {
    return this.locker.looks(admin, id, page);
  }

  @Post('doors/:id/:step')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async decide(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('step', stepOf(ADMIN_STEP)) step: keyof typeof ADMIN_STEP): Promise<void> {
    if (step === 'open') await this.twoFactor.requireFresh(admin);
    await this.locker.step(admin, id, ADMIN_STEP[step]);
  }
}
