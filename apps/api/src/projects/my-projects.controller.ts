import type { IncomingMessage } from 'node:http';
import { applyDecorators, Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsIn, IsOptional, IsString, IsUUID, MaxLength, ValidateBy, ValidateIf, type ValidationArguments } from 'class-validator';
import { type Amenity, LIMITS, type Pin, PROJECT_FILE_KINDS, PROJECT_STEPS, PROJECT_TYPES, projectAnswerOk, type ProjectField, type ProjectFileKind, type ProjectKind, type ProjectStage, type ProjectStep, type ProjectType } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { ForALook } from '../auth/look.service.js';
import { Roles, RolesGuard, Team } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, Trim } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type MyProjects, MyProjectsService, type ProjectBody } from './my-projects.service.js';
import { ProjectFilesService } from './project-files.service.js';
import { PROJECT_STATES, type ProjectFileView, type ProjectFull, type ProjectLine, type ProjectState } from './project-view.js';
import { PublicWords } from '../words/public-words.decorator.js';

/** Left out = not changed, null = the answer was taken away. The rule of each answer is the one of the website. */
const Answer = () =>
  applyDecorators(
    ValidateIf((_, value) => value !== undefined),
    ValidateBy({ name: 'answer', validator: { validate: (value, args) => projectAnswerOk((args as ValidationArguments).property as ProjectField, value), defaultMessage: () => 'answer' } }),
  );
class SaveProjectBody implements ProjectBody {
  @IsOptional()
  @IsIn(PROJECT_STEPS)
  step?: ProjectStep;

  @CleanText()
  @Answer()
  name?: string | null;

  /** A developer says what he develops; once said it is changed, never taken away. */
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(PROJECT_TYPES)
  type?: ProjectType;

  @Answer()
  kinds?: ProjectKind[];

  @Answer()
  stage?: ProjectStage | null;

  @Answer()
  readyBy?: string | null;

  @Answer()
  cityId?: string | null;

  @Answer()
  areaId?: string | null;

  @CleanText()
  @Answer()
  areaText?: string | null;

  @CleanText()
  @Answer()
  address?: string | null;

  @Answer()
  pin?: Pin | null;

  @CleanText()
  @Answer()
  rera?: string | null;

  @Answer()
  amenities?: Amenity[];

  /** Lines stay as they were written. */
  @Trim()
  @Answer()
  about?: string | null;
}
/** What can be filled in without a new check, on a project that is up already (owner, 27/12/2026). */
class FillBody {
  @Answer()
  pin?: Pin | null;

  @CleanText()
  @Answer()
  rera?: string | null;
}
class MyProjectsQuery extends ListQuery {
  @IsOptional()
  @IsIn(PROJECT_STATES)
  status?: ProjectState;
}
class AddFileQuery {
  @IsIn(PROJECT_FILE_KINDS)
  kind!: ProjectFileKind;

  /** Of a PDF. */
  @IsOptional()
  @IsString()
  @CleanText()
  @MaxLength(LIMITS.fileName)
  name?: string;
}
class OrderBody {
  @IsUUID(undefined, { each: true })
  @ArrayMaxSize(50)
  ids!: string[];
}

/** The projects of the own company of a builder (P2 Project; Phase 6.2) or a developer (P3; Phase 7.3). Every route works only on those. */
@ApiTags('builder')
@Controller('builder/projects')
@Feature('projects')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BUILDER', 'DEVELOPER')
@Team('MANAGER')
export class MyProjectsController {
  constructor(
    private readonly projects: MyProjectsService,
    private readonly files: ProjectFilesService,
  ) {}

  @Get()
  @Team('MANAGER', 'SALES')
  @ForALook()
  list(@CurrentMember() member: AuthMember, @Query() query: MyProjectsQuery): Promise<ListPage<ProjectLine>> {
    return this.projects.list(member, query);
  }

  @Get('summary')
  @Team('MANAGER', 'SALES')
  @ForALook()
  summary(@CurrentMember() member: AuthMember): Promise<MyProjects> {
    return this.projects.summary(member);
  }

  @Get(':id')
  @Team('MANAGER', 'SALES')
  @ForALook()
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<ProjectFull> {
    return this.projects.one(member, id);
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  start(@CurrentMember() member: AuthMember, @Body() body: SaveProjectBody): Promise<{ id: string }> {
    return this.projects.start(member, body);
  }

  @Post(':id/save')
  @PublicWords()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async save(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: SaveProjectBody): Promise<void> {
    await this.projects.save(member, id, body);
  }

  @Post(':id/fill')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async fill(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: FillBody): Promise<void> {
    await this.projects.fill(member, id, body);
  }

  @Post(':id/send')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async send(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.projects.send(member, id);
  }

  @Post(':id/reopen')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async reopen(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.projects.reopen(member, id);
  }

  @Post(':id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  remove(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ undo: boolean }> {
    return this.projects.remove(member, id);
  }

  @Post(':id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.projects.restore(member, id);
  }

  /** The request body is the file itself. */
  @Post(':id/files')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.OK)
  addFile(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() query: AddFileQuery, @Req() req: IncomingMessage): Promise<ProjectFileView> {
    return this.files.add(member, id, query, req);
  }

  @Post(':id/files/order')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async order(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: OrderBody): Promise<void> {
    await this.files.order(member, id, body.ids);
  }

  @Post(':id/files/:file/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeFile(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('file', ParseUUIDPipe) file: string): Promise<void> {
    await this.files.remove(member, id, file);
  }

  /** "Undo", for some minutes. */
  @Post(':id/files/:file/restore')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  restoreFile(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('file', ParseUUIDPipe) file: string): Promise<ProjectFileView> {
    return this.files.restore(member, id, file);
  }
}
