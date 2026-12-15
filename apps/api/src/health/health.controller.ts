import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';

class HealthResponse {
  status!: 'ok';
  version!: string;
  environment!: string;
  time!: string;
}

class ReadyResponse {
  status!: 'ok' | 'error';
  database!: 'ok' | 'down';
  version!: string;
}

@ApiTags('health')
@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  /** Liveness: the server process is up. */
  @Get()
  @ApiOkResponse({ type: HealthResponse })
  check(): HealthResponse {
    return {
      status: 'ok',
      version: this.config.version,
      environment: this.config.environment,
      time: new Date().toISOString(),
    };
  }

  /**
   * Readiness: the server can reach the database. The hosting health check uses this before traffic
   * is switched to a new version (V5-19 zero-downtime deploy).
   */
  @Get('ready')
  @ApiOkResponse({ type: ReadyResponse })
  @ApiServiceUnavailableResponse({ type: ReadyResponse })
  async ready(): Promise<ReadyResponse> {
    if (!(await this.database.ping())) {
      const down: ReadyResponse = { status: 'error', database: 'down', version: this.config.version };
      throw new ServiceUnavailableException(down);
    }
    return { status: 'ok', database: 'ok', version: this.config.version };
  }
}
