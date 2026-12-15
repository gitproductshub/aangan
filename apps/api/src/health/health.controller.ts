import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { APP_CONFIG, type AppConfig } from '../config.js';

class HealthResponse {
  status!: 'ok';
  version!: string;
  environment!: string;
  time!: string;
}

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /** Used by the hosting health check before traffic is switched to a new version (V5-19). */
  @Get()
  @SkipThrottle()
  @ApiOkResponse({ type: HealthResponse })
  check(): HealthResponse {
    return {
      status: 'ok',
      version: this.config.version,
      environment: this.config.environment,
      time: new Date().toISOString(),
    };
  }
}
