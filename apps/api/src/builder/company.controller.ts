import type { IncomingMessage } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseEnumPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { ValidateBy, ValidateIf } from 'class-validator';
import { isCompany, isCompanyAbout, isOfficeAddress, isSinceYear } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { ForALook } from '../auth/look.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText, Trim } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { COMPANY_PICTURES, type CompanyInput, type CompanyPicture, type CompanyPictures, CompanyService, type OwnCompany } from './company.service.js';
import { PublicWords } from '../words/public-words.decorator.js';

const IsIt = (name: string, validate: (value: unknown) => boolean) => ValidateBy({ name, validator: { validate, defaultMessage: () => name } });
const MayBeEmpty = () => ValidateIf((_, value) => value !== null);

class CompanyBody implements CompanyInput {
  @CleanText()
  @IsIt('name', isCompany)
  name!: string;

  @IsIt('since', (year) => isSinceYear(year))
  since!: number;

  /** Lines stay as they were written. */
  @MayBeEmpty()
  @Trim()
  @IsIt('about', isCompanyAbout)
  about!: string | null;

  @MayBeEmpty()
  @CleanText()
  @IsIt('address', isOfficeAddress)
  address!: string | null;
}
const PICTURE = new ParseEnumPipe(COMPANY_PICTURES);

/** What everybody sees of a company, changed by its owner: a builder (P2 Company; Phase 6.1) or a developer (P3 Company; Phase 7.1). Every route works only on the company of who is logged in. */
@ApiTags('builder')
@Controller('builder/company')
@Feature('profile')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BUILDER', 'DEVELOPER')
export class CompanyController {
  constructor(private readonly company: CompanyService) {}

  @Get()
  @ForALook()
  read(@CurrentMember() member: AuthMember): Promise<OwnCompany> {
    return this.company.read(member);
  }

  @Post()
  @PublicWords()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async save(@CurrentMember() member: AuthMember, @Body() body: CompanyBody): Promise<void> {
    await this.company.save(member, { ...body, about: body.about || null, address: body.address || null });
  }

  /** `logo` or `banner`; the request body is the picture itself. */
  @Post('pictures/:which')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.OK)
  picture(@CurrentMember() member: AuthMember, @Param('which', PICTURE) which: CompanyPicture, @Req() req: IncomingMessage): Promise<CompanyPictures> {
    return this.company.picture(member, which, req);
  }

  @Post('pictures/:which/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async removePicture(@CurrentMember() member: AuthMember, @Param('which', PICTURE) which: CompanyPicture): Promise<void> {
    await this.company.removePicture(member, which);
  }
}
