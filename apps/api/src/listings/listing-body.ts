import { applyDecorators } from '@nestjs/common';
import { IsIn, IsOptional, ValidateBy, ValidateIf, type ValidationArguments } from 'class-validator';
import {
  type Amenity,
  type AreaUnit,
  type Facing,
  type Furnishing,
  LISTING_PURPOSES,
  listingAnswerOk,
  type ListingField,
  type ListingFields,
  type ListingPurpose,
  type ListingStep,
  type Ownership,
  type Pin,
  type Possession,
  type Tenant,
  type Water,
  type Whose,
  type Zone,
} from '@aangan/validation';
import { CleanText, Trim } from '../common/validators.js';

/** "more" was a step of its own until Phase 3.5a: an app that is still open from before may say it. */
const STEPS = ['type', 'owner', 'place', 'price', 'details', 'more', 'media', 'words'];
/** Left out = not changed, null = the answer was taken away. The rule of each answer is the one of the website. */
const Answer = () =>
  applyDecorators(
    ValidateIf((_, value) => value !== undefined),
    ValidateBy({ name: 'answer', validator: { validate: (value, args) => listingAnswerOk((args as ValidationArguments).property as ListingField, value), defaultMessage: () => 'answer' } }),
  );

/** Some answers of the steps of "Add property", saved while the member goes on. */
export class ListingBody implements Partial<ListingFields> {
  @IsOptional()
  @IsIn(STEPS)
  step?: ListingStep;

  @IsOptional()
  @IsIn(LISTING_PURPOSES)
  purpose?: ListingPurpose;

  @Answer()
  typeId?: string;

  @Answer()
  cityId?: string | null;

  @Answer()
  areaId?: string | null;

  @CleanText()
  @Answer()
  areaText?: string | null;

  @Answer()
  pincode?: string | null;

  @CleanText()
  @Answer()
  address?: string | null;

  @Answer()
  pin?: Pin | null;

  @Answer()
  size?: number | null;

  @Answer()
  unit?: AreaUnit | null;

  @Answer()
  price?: number | null;

  @Answer()
  bhk?: number | null;

  @Answer()
  floor?: number | null;

  @Answer()
  floors?: number | null;

  @Answer()
  lift?: boolean | null;

  @Answer()
  parking?: number | null;

  @Answer()
  maintenance?: number | null;

  @Answer()
  carpet?: number | null;

  @Answer()
  builtUp?: number | null;

  @Answer()
  superBuiltUp?: number | null;

  @Answer()
  facing?: Facing | null;

  @Answer()
  vastu?: boolean | null;

  @Answer()
  possession?: Possession | null;

  @Answer()
  ownership?: Ownership | null;

  @Answer()
  gated?: boolean | null;

  @Answer()
  amenities?: Amenity[];

  @CleanText()
  @Answer()
  school?: string | null;

  @CleanText()
  @Answer()
  hospital?: string | null;

  @Trim()
  @Answer()
  description?: string | null;

  @Answer()
  deposit?: number | null;

  @Answer()
  tenants?: Tenant[];

  @Answer()
  furnishing?: Furnishing | null;

  @CleanText()
  @Answer()
  survey?: string | null;

  @Answer()
  water?: Water[];

  @Answer()
  road?: boolean | null;

  @Answer()
  truck?: boolean | null;

  @Answer()
  power?: number | null;

  @Answer()
  zone?: Zone | null;

  /** These three only from a broker (listing-source.ts). */
  @Answer()
  whose?: Whose | null;

  @CleanText()
  @Answer()
  ownerName?: string | null;

  @Answer()
  ownerPhone?: string | null;
}
