import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { type Furnishing, FURNISHINGS, LIMITS, LISTING_PURPOSES, type ListingPurpose, NEAR_KM, type Possession, POSSESSIONS, SEARCH_BHK, SEARCH_SORTS, type SearchSort, type Tenant, TENANTS, type Zone, ZONES } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { CleanText, IsRupees } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import type { OpenLine } from './open-view.js';
import { type OpenPage, PropertiesService } from './properties.service.js';

const asksNear = ({ lat, lng, km }: FindQuery) => lat !== undefined || lng !== undefined || km !== undefined;

class FindQuery extends ListQuery {
  @IsIn(LISTING_PURPOSES)
  purpose!: ListingPurpose;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.search)
  q?: string;

  @IsOptional()
  @IsUUID()
  cityId?: string;

  @IsOptional()
  @IsUUID()
  areaId?: string;

  @IsOptional()
  @IsUUID()
  typeId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsRupees()
  min?: number;

  @IsOptional()
  @Type(() => Number)
  @IsRupees()
  max?: number;

  @IsOptional()
  @Type(() => Number)
  @IsIn(SEARCH_BHK)
  bhk?: number;

  @IsOptional()
  @IsIn(FURNISHINGS)
  furnishing?: Furnishing;

  @IsOptional()
  @IsIn(TENANTS)
  tenant?: Tenant;

  @IsOptional()
  @IsIn(POSSESSIONS)
  possession?: Possession;

  @IsOptional()
  @IsIn(ZONES)
  zone?: Zone;

  @IsOptional()
  @IsIn(['1'])
  road?: '1';

  @IsOptional()
  @IsIn(SEARCH_SORTS)
  sort?: SearchSort;

  /** "Near me": the three belong together. The screen rounds the place to about 100 m; it is not kept and not written down. */
  @ValidateIf(asksNear)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(6)
  @Max(38)
  lat?: number;

  @ValidateIf(asksNear)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(68)
  @Max(98)
  lng?: number;

  @ValidateIf(asksNear)
  @Type(() => Number)
  @IsIn(NEAR_KM)
  km?: number;
}
class SaveBody {
  @IsBoolean()
  on!: boolean;
}

/** The open properties of everybody (P5 Kharidna, Rent; Phase 3.6: customers; the other roles in their own Parts). */
@ApiTags('properties')
@Controller('properties')
@UseGuards(SessionGuard, RolesGuard)
@Roles('CUSTOMER')
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Get()
  find(@CurrentMember() member: AuthMember, @Query() { limit, cursor, back, skip, end, road, lat, lng, km, ...filter }: FindQuery): Promise<ListPage<OpenLine>> {
    return this.properties.find(member, { ...filter, road: road === '1', near: lat !== undefined && lng !== undefined && km !== undefined ? { lat, lng, km } : undefined }, { limit, cursor, back, skip, end });
  }

  @Get('saved')
  saved(@CurrentMember() member: AuthMember, @Query() page: ListQuery): Promise<ListPage<OpenLine>> {
    return this.properties.own(member, 'saved', page);
  }

  @Get('seen')
  seen(@CurrentMember() member: AuthMember, @Query() page: ListQuery): Promise<ListPage<OpenLine>> {
    return this.properties.own(member, 'seen', page);
  }

  @Get(':id')
  one(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<OpenPage> {
    return this.properties.one(member, id);
  }

  @Post(':id/save')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async save(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { on }: SaveBody): Promise<void> {
    await this.properties.save(member, id, on);
  }

  @Post(':id/seen')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async see(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.properties.see(member, id);
  }
}
