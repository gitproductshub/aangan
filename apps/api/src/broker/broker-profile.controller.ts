import type { IncomingMessage } from 'node:http';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsUUID, ValidateBy, ValidateIf } from 'class-validator';
import { isExperience, isOffice, isOfficeAddress, MOST_BROKER_AREAS } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { ForALook } from '../auth/look.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type BrokerProfileInput, BrokerProfileService, type OwnBrokerProfile, type Pictures } from './broker-profile.service.js';
import { PublicWords } from '../words/public-words.decorator.js';

class ProfileBody implements BrokerProfileInput {
  @CleanText()
  @ValidateBy({ name: 'office', validator: { validate: (v) => typeof v === 'string' && isOffice(v), defaultMessage: () => 'office' } })
  office!: string;

  @ValidateIf((_, value) => value !== null)
  @CleanText()
  @ValidateBy({ name: 'address', validator: { validate: isOfficeAddress, defaultMessage: () => 'address' } })
  address!: string | null;

  @ValidateBy({ name: 'years', validator: { validate: isExperience, defaultMessage: () => 'years' } })
  years!: number;

  @IsArray()
  @ArrayMaxSize(MOST_BROKER_AREAS)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  areaIds!: string[];
}

/** What everybody sees of a broker, changed by himself (P4 Profile; Phase 5.1). Every route works only on the logged-in broker. */
@ApiTags('broker')
@Controller('broker/profile')
@Feature('profile')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BROKER')
export class BrokerProfileController {
  constructor(private readonly profile: BrokerProfileService) {}

  @Get()
  @ForALook()
  read(@CurrentMember() member: AuthMember): Promise<OwnBrokerProfile> {
    return this.profile.read(member);
  }

  @Post()
  @PublicWords()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async save(@CurrentMember() member: AuthMember, @Body() body: ProfileBody): Promise<void> {
    await this.profile.save(member, { ...body, address: body.address || null });
  }

  /** The request body is the picture itself. */
  @Post('photo')
  @Idempotent()
  @ApiConsumes('application/octet-stream')
  @HttpCode(HttpStatus.OK)
  photo(@CurrentMember() member: AuthMember, @Req() req: IncomingMessage): Promise<Pictures> {
    return this.profile.photo(member, req);
  }

  @Post('photo/remove')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async removePhoto(@CurrentMember() member: AuthMember): Promise<void> {
    await this.profile.removePhoto(member);
  }
}
