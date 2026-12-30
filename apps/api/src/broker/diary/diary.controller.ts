import type { IncomingMessage, ServerResponse } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseEnumPipe, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateBy, ValidateIf, ValidateNested } from 'class-validator';
import { type AreaUnit, CONTACT_KINDS, type ContactKind, DIARY, LIMITS, LISTING_PURPOSES, type ListingField, listingAnswerOk, type ListingPurpose } from '@aangan/validation';
import type { AuthMember } from '../../auth/auth.service.js';
import { ForAPrivateLook } from '../../auth/look.service.js';
import { Roles, RolesGuard } from '../../auth/roles.guard.js';
import { Feature } from '../../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../../auth/session.guard.js';
import { type ListPage, ListQuery } from '../../common/list-page.js';
import { CleanLines, CleanText, IsCallTime, IsContactName, IsContactPhone, IsDiaryText, IsRupees, OrNull } from '../../common/validators.js';
import { FILE_SIZES, type FileSize } from '../../files/file-links.js';
import { Idempotent } from '../../idempotency/idempotency.interceptor.js';
import { type ContactFull, DiaryContactsService, type DiaryExport } from './diary-contacts.service.js';
import { DIARY_FILE_KINDS, type DiaryFileKind, type DiaryFileLine, DiaryFilesService } from './diary-files.service.js';
import { DiaryNotesService, NOTE_SHOWS, type NoteShow } from './diary-notes.service.js';
import { DiaryPropertyService, type Door, type PropertyFull } from './diary-property.service.js';
import type { ContactInput, ContactLine, DiaryNote, PropertyInput, PropertyLine } from './diary-shapes.js';

class SearchQuery extends ListQuery {
  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;
}
class ContactsQuery extends SearchQuery {
  @IsOptional()
  @IsIn(CONTACT_KINDS)
  kind?: ContactKind;
}
class PropertiesQuery extends SearchQuery {
  @IsOptional()
  @IsIn(LISTING_PURPOSES)
  purpose?: ListingPurpose;
}
class FilesQuery extends SearchQuery {
  @IsOptional()
  @IsIn(DIARY_FILE_KINDS)
  kind?: DiaryFileKind;
}
class NotesQuery extends ListQuery {
  @IsIn(NOTE_SHOWS)
  show!: NoteShow;
}
class Person {
  @CleanText()
  @IsContactName()
  name!: string;

  @OrNull()
  @IsContactPhone()
  phone!: string | null;
}
class ContactBody extends Person implements ContactInput {
  @IsIn(CONTACT_KINDS)
  kind!: ContactKind;
}
class ImportBody {
  @IsIn(CONTACT_KINDS)
  kind!: ContactKind;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DIARY.import)
  @ValidateNested({ each: true })
  @Type(() => Person)
  people!: Person[];
}
/** The same rule as for the property of a listing. */
const Answer = (field: ListingField) => ValidateBy({ name: field, validator: { validate: (v) => listingAnswerOk(field, v), defaultMessage: () => field } });
class PropertyBody implements PropertyInput {
  @IsIn(LISTING_PURPOSES)
  purpose!: ListingPurpose;

  @IsUUID()
  typeId!: string;

  @CleanText()
  @IsString()
  @MinLength(2)
  @MaxLength(LIMITS.city)
  place!: string;

  @OrNull()
  @CleanText()
  @IsString()
  @MinLength(1)
  @MaxLength(LIMITS.address)
  address!: string | null;

  @OrNull()
  @IsRupees()
  price!: number | null;

  @OrNull()
  @Answer('size')
  size!: number | null;

  @OrNull()
  @Answer('unit')
  unit!: AreaUnit | null;

  @OrNull()
  @Answer('bhk')
  bhk!: number | null;

  @OrNull()
  @CleanLines()
  @IsDiaryText()
  note!: string | null;

  @OrNull()
  @IsUUID()
  contactId!: string | null;

  @OrNull()
  @ValidateNested()
  @Type(() => Person)
  owner!: Person | null;
}
class DoorBody {
  @IsIn(['WEBSITE', 'NETWORK'])
  door!: Door;
}
class NoteBody {
  @CleanLines()
  @IsDiaryText()
  text!: string;

  /** Left out = stays as it is (also a time that is over). */
  @ValidateIf((body: NoteBody) => body.remindAt !== undefined && body.remindAt !== null)
  @IsCallTime()
  remindAt?: string | null;
}
class NewNoteBody extends NoteBody {
  @OrNull()
  @IsUUID()
  contactId!: string | null;

  /** About one of the two at most. */
  @ValidateIf((body: NewNoteBody) => body.propertyId !== null)
  @IsUUID()
  @ValidateBy({ name: 'one', validator: { validate: (_, args) => (args?.object as NewNoteBody).contactId === null, defaultMessage: () => 'one' } })
  propertyId!: string | null;
}
class DoneBody {
  @IsBoolean()
  done!: boolean;
}
class AddFileQuery {
  @IsIn(DIARY_FILE_KINDS)
  kind!: DiaryFileKind;
}
class NameBody {
  @CleanText()
  @IsContactName()
  name!: string;
}
const timeOf = ({ text, remindAt }: NoteBody) => ({ text, remindAt: typeof remindAt === 'string' ? new Date(remindAt) : remindAt });

/**
 * The private diary of the logged-in broker (P4 "Mera Private Data", V3-10; Phase 5.5). Nobody else has a route to it: no other broker, no customer, no staff, no
 * Super Admin. Answers to a write carry only ids and numbers, because they are kept for a day for a second try (idempotency).
 */
@ApiTags('broker')
@Controller('broker/diary')
@Feature('diary')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BROKER')
export class DiaryController {
  constructor(
    private readonly contacts: DiaryContactsService,
    private readonly notes: DiaryNotesService,
    private readonly property: DiaryPropertyService,
    private readonly files: DiaryFilesService,
  ) {}

  @Get('export')
  everything(@CurrentMember() member: AuthMember): Promise<DiaryExport> {
    return this.contacts.everything(member);
  }

  @Get('contacts')
  @ForAPrivateLook()
  listContacts(@CurrentMember() member: AuthMember, @Query() { kind, q, ...page }: ContactsQuery): Promise<ListPage<ContactLine>> {
    return this.contacts.list(member, { kind, q }, page);
  }

  @Post('contacts')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  addContact(@CurrentMember() member: AuthMember, @Body() body: ContactBody): Promise<{ id: string; known: boolean }> {
    return this.contacts.add(member, body);
  }

  @Post('contacts/import')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  importContacts(@CurrentMember() member: AuthMember, @Body() { kind, people }: ImportBody): Promise<{ added: number; known: number }> {
    return this.contacts.import(member, kind, people);
  }

  @Get('contacts/:id')
  @ForAPrivateLook()
  oneContact(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<ContactFull> {
    return this.contacts.one(member, id);
  }

  @Post('contacts/:id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async changeContact(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: ContactBody): Promise<void> {
    await this.contacts.change(member, id, body);
  }

  @Post('contacts/:id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeContact(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.contacts.remove(member, id);
  }

  @Post('contacts/:id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restoreContact(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.contacts.restore(member, id);
  }

  @Get('notes')
  @ForAPrivateLook()
  listNotes(@CurrentMember() member: AuthMember, @Query() { show, ...page }: NotesQuery): Promise<ListPage<DiaryNote>> {
    return this.notes.list(member, show, page);
  }

  @Get('reminders')
  @ForAPrivateLook()
  reminders(@CurrentMember() member: AuthMember): Promise<DiaryNote[]> {
    return this.notes.reminders(member);
  }

  @Post('notes')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  addNote(@CurrentMember() member: AuthMember, @Body() { contactId, propertyId, ...body }: NewNoteBody): Promise<{ id: string }> {
    return this.notes.add(member, timeOf(body), { contactId, propertyId });
  }

  @Post('notes/:id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async changeNote(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: NoteBody): Promise<void> {
    await this.notes.change(member, id, timeOf(body));
  }

  @Post('notes/:id/done')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async noteDone(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { done }: DoneBody): Promise<void> {
    await this.notes.done(member, id, done);
  }

  @Post('notes/:id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeNote(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.notes.remove(member, id);
  }

  @Post('notes/:id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restoreNote(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.notes.restore(member, id);
  }

  @Get('property')
  @ForAPrivateLook()
  listProperty(@CurrentMember() member: AuthMember, @Query() { purpose, q, ...page }: PropertiesQuery): Promise<ListPage<PropertyLine>> {
    return this.property.list(member, { purpose, q }, page);
  }

  @Post('property')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  addProperty(@CurrentMember() member: AuthMember, @Body() body: PropertyBody): Promise<{ id: string }> {
    return this.property.add(member, body);
  }

  @Get('property/:id')
  @ForAPrivateLook()
  oneProperty(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<PropertyFull> {
    return this.property.one(member, id);
  }

  @Post('property/:id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async changeProperty(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() body: PropertyBody): Promise<void> {
    await this.property.change(member, id, body);
  }

  @Post('property/:id/put-up')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  putUp(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { door }: DoorBody): Promise<{ id: string }> {
    return this.property.putUp(member, id, door);
  }

  @Post('property/:id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeProperty(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.property.remove(member, id);
  }

  @Post('property/:id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restoreProperty(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.property.restore(member, id);
  }

  /** The request body is the photo itself. */
  @Post('property/:id/photos')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.OK)
  addPhoto(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Req() req: IncomingMessage): Promise<{ id: string }> {
    return this.files.add(member, 'PHOTO', id, req);
  }

  @Get('files')
  @ForAPrivateLook()
  listFiles(@CurrentMember() member: AuthMember, @Query() { kind, q, ...page }: FilesQuery): Promise<ListPage<DiaryFileLine>> {
    return this.files.list(member, { kind, q }, page);
  }

  /** The request body is the file itself. */
  @Post('files')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.OK)
  addFile(@CurrentMember() member: AuthMember, @Query() { kind }: AddFileQuery, @Req() req: IncomingMessage): Promise<{ id: string }> {
    return this.files.add(member, kind, null, req);
  }

  @Post('files/:id')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async nameFile(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { name }: NameBody): Promise<void> {
    await this.files.rename(member, id, name);
  }

  @Post('files/:id/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeFile(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.files.remove(member, id);
  }

  @Post('files/:id/restore')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async restoreFile(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.files.restore(member, id);
  }

  /** One screen shows many photos: they count only per IP. Kept nowhere on the way or in the browser. */
  @Get('files/:id/:size')
  @ForAPrivateLook()
  @SkipThrottle({ account: true })
  async file(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('size', new ParseEnumPipe(FILE_SIZES)) size: FileSize, @Res() res: ServerResponse): Promise<void> {
    const { type, file } = await this.files.open(member, id, size);
    res.setHeader('Content-Type', type);
    res.setHeader('Content-Length', file.length);
    res.setHeader('Cache-Control', 'private, no-store');
    if (type === 'application/pdf') res.setHeader('Content-Disposition', `inline; filename="aangan-${id.slice(-8)}.pdf"`);
    res.end(file);
  }
}
