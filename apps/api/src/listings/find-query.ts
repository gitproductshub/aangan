import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { type Furnishing, FURNISHINGS, LIMITS, LISTING_PURPOSES, type ListingPurpose, NEAR_KM, type Possession, POSSESSIONS, SEARCH_BHK, SEARCH_SORTS, type SearchSort, type Tenant, TENANTS, type Zone, ZONES } from '@aangan/validation';
import { ListQuery } from '../common/list-page.js';
import { CleanText, IsRupees } from '../common/validators.js';
import type { PropertyFilter } from '../search/property-search.js';

const asksNear = ({ lat, lng, km }: FindQuery) => lat !== undefined || lng !== undefined || km !== undefined;

/** What somebody looks for, in the address of the question: the panels and the website. */
export class FindQuery extends ListQuery {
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

/** The question, and which page of the answer. */
export function readFind({ limit, cursor, back, skip, end, road, lat, lng, km, ...filter }: FindQuery): { filter: PropertyFilter; page: ListQuery } {
  return { filter: { ...filter, road: road === '1', near: lat !== undefined && lng !== undefined && km !== undefined ? { lat, lng, km } : undefined }, page: { limit, cursor, back, skip, end } };
}
