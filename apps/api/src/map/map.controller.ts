import type { ServerResponse } from 'node:http';
import { Controller, Get, HttpException, HttpStatus, Inject, Param, ParseIntPipe, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { LIMITS } from '@aangan/validation';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { ForALook } from '../auth/look.service.js';
import { SessionGuard } from '../auth/session.guard.js';
import { LOCALES, type Locale } from '../common/locale.js';
import { CleanText } from '../common/validators.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { type FoundPlaces, MapService } from './map.service.js';
import { MapError, type MapLook } from './map.types.js';
import { pictureLinkOk } from './picture-links.js';

const MOST_ZOOM = 21;

export class MapSearchQuery {
  @CleanText()
  @IsString()
  @MinLength(2)
  @MaxLength(LIMITS.search)
  q!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;

  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(LIMITS.city)
  city?: string;

  @IsIn(LOCALES)
  lang!: Locale;
}
/** "free" = the pictures of the chosen company do not come on this phone. */
export class InsteadQuery {
  @IsOptional()
  @IsIn(['free'])
  provider?: 'free';
}
class SearchQuery extends MapSearchQuery {
  @IsOptional()
  @IsIn(['free'])
  provider?: 'free';
}
class LinkQuery {
  @Type(() => Number)
  @IsInt()
  until!: number;

  @IsString()
  @MaxLength(64)
  sig!: string;
}

export const askOf = ({ q, lat, lng, city, lang }: MapSearchQuery) => ({ text: q, lat, lng, city: city ?? null, locale: lang });

/** Every problem of a map company in our own words; the screen has a line for it (en / hi / gu). */
export async function mapAnswer<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof MapError) throw refuse(error.problem === 'busy' ? 'MAP_BUSY' : 'MAP_OFF', HttpStatus.SERVICE_UNAVAILABLE);
    throw error;
  }
}
const refuse = (code: string, status: HttpStatus) => new HttpException({ statusCode: status, code }, status);

/** The map of a property (Common p3; owner, 25/12/2026, Phase 3.5b): which company draws it, and finding a road, area or apartment. */
@ApiTags('map')
@Controller('map')
export class MapController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly map: MapService,
  ) {}

  @Get('look')
  @UseGuards(SessionGuard)
  @ForALook()
  look(@Query() { provider }: InsteadQuery): Promise<MapLook> {
    return mapAnswer(this.map.look(provider));
  }

  @Get('search')
  @UseGuards(SessionGuard)
  search(@Query() query: SearchQuery): Promise<FoundPlaces> {
    return mapAnswer(this.map.search(askOf(query), query.provider));
  }

  /** One picture of the map. No login here: the signed address is the key (`look` gives it); one map asks for many at once. */
  @Get('pictures/:z/:x/:y')
  @SkipThrottle({ account: true })
  async picture(@Param('z', ParseIntPipe) z: number, @Param('x', ParseIntPipe) x: number, @Param('y', ParseIntPipe) y: number, @Query() link: LinkQuery, @Res() res: ServerResponse): Promise<void> {
    if (!pictureLinkOk(this.config.hashSecret, link.until, link.sig)) throw refuse('FILE_LINK_OVER', HttpStatus.FORBIDDEN);
    if (z < 0 || z > MOST_ZOOM || [x, y].some((n) => n < 0 || n >= 2 ** z)) throw refuse('NOT_FOUND', HttpStatus.NOT_FOUND);
    const { type, body, keep } = await mapAnswer(this.map.picture(z, x, y));
    res.setHeader('Content-Type', type);
    res.setHeader('Content-Length', body.length);
    // As long as the company says; else a day, in this browser only.
    res.setHeader('Cache-Control', keep ?? 'private, max-age=86400');
    res.end(body);
  }
}
