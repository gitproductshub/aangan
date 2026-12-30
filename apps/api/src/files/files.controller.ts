import type { ServerResponse } from 'node:http';
import { pipeline } from 'node:stream';
import { Controller, Get, Headers, HttpException, HttpStatus, Inject, Logger, Param, ParseEnumPipe, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsInt, IsString, MaxLength } from 'class-validator';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';
import { FILE_SIZES, fileKey, fileLinkOk, type FileSize } from './file-links.js';

class LinkQuery {
  @Type(() => Number)
  @IsInt()
  until!: number;

  @IsString()
  @MaxLength(64)
  sig!: string;
}

const RANGE = /^bytes=\d{0,15}-\d{0,15}$/;
/** What was put there by us; anything else is given as plain bytes. */
const TYPES = new Set(['image/webp', 'image/png', 'video/mp4', 'application/pdf']);

/**
 * A photo, video or PDF of a property, through our own address: the storage itself stays private and can be changed. No login here:
 * the link is the key. Only somebody who may see the file gets one from the API, and it ends after 1 to 2 hours.
 */
@ApiTags('files')
@Controller('files')
// One screen shows many photos: they do not count as requests of the account, only per IP.
@SkipThrottle({ account: true })
export class FilesController {
  private readonly logger = new Logger('Files');

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
  ) {}

  @Get(':id/:size')
  async one(@Param('id', ParseUUIDPipe) id: string, @Param('size', new ParseEnumPipe(FILE_SIZES)) size: FileSize, @Query() link: LinkQuery, @Headers('range') range: string | undefined, @Res() res: ServerResponse): Promise<void> {
    if (!fileLinkOk(this.config.hashSecret, id, size, link.until, link.sig)) throw refuse('FILE_LINK_OVER', HttpStatus.FORBIDDEN);
    const file = await this.storage?.get(fileKey(id, size), range && RANGE.test(range) ? range : undefined).catch((error: unknown) => {
      this.logger.error(`File not read: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
    });
    if (!file) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
    res.statusCode = file.status;
    res.setHeader('Content-Length', file.bytes);
    res.setHeader('Accept-Ranges', 'bytes');
    if (file.range) res.setHeader('Content-Range', file.range);
    res.setHeader('Cache-Control', `private, max-age=${Math.max(0, Math.floor(link.until - Date.now() / 1000))}, immutable`);
    // A picture may stay 5 minutes in the net of the hosting, near the visitor (Phase 4.6): there too only this link opens it. Papers and videos never.
    if (file.type.startsWith('image/')) res.setHeader('CDN-Cache-Control', `public, max-age=${Math.min(300, Math.max(0, Math.floor(link.until - Date.now() / 1000)))}`);
    res.setHeader('Content-Type', TYPES.has(file.type) ? file.type : 'application/octet-stream');
    if (file.type === 'application/pdf') res.setHeader('Content-Disposition', `inline; filename="aangan-${id.slice(-8)}.pdf"`);
    // A line that broke in the middle is not an error of ours.
    pipeline(file.body, res, () => undefined);
  }
}

const refuse = (code: string, status: HttpStatus) => new HttpException({ statusCode: status, code }, status);
