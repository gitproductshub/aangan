import { Controller, Get, Header, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { APP_CONFIG, type AppConfig } from '../config.js';

class VersionPolicyResponse {
  /** The oldest website build allowed to keep running (0 = no limit). */
  minBuild!: number;
  /** Website versions switched off at once. */
  blocked!: string[];
}

@ApiTags('app')
@Controller('app')
export class AppController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /** Minimum version check (V5-19): open copies of the website ask this and refresh themselves when too old. Public. */
  @Get('version-policy')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: VersionPolicyResponse })
  versionPolicy(): VersionPolicyResponse {
    return { ...this.config.versionPolicy };
  }
}
