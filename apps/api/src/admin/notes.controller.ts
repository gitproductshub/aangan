import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText, IsNote } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { NotesService, type NoteView } from './notes.service.js';

class NoteBody {
  @CleanText()
  @IsNote()
  text!: string;
}
class NoteResponse implements NoteView {
  id!: string;
  text!: string;
  at!: string;
}

/** Super Admin > Home > "My notes" (Phase 2.8). Every route works only on the own notes. */
@ApiTags('admin')
@Controller('admin/notes')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Get()
  @ApiOkResponse({ type: [NoteResponse] })
  list(@CurrentMember() admin: AuthMember): Promise<NoteView[]> {
    return this.notes.list(admin);
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async add(@CurrentMember() admin: AuthMember, @Body() body: NoteBody): Promise<void> {
    await this.notes.add(admin, body.text);
  }

  @Post(':id/done')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async done(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.notes.mark(admin, id, true);
  }

  @Post(':id/back')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async back(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.notes.mark(admin, id, false);
  }
}
