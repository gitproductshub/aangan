import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { type ProviderState, ProviderHealthService } from './provider-health.service.js';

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
  /** Last hourly check of the active captcha provider (not part of readiness: a provider outage never stops deploys). */
  captcha!: ProviderState;
  /** Last hourly check of the active email provider. */
  email!: ProviderState;
  /** Last hourly check of the Google login keys. */
  google!: ProviderState;
  /** Last hourly check of the translation key; off = not set (never stops a deploy: only publishing a new text waits). */
  translation!: ProviderState;
  /** Last hourly check of the photo storage; off = no keys (never stops a deploy: only adding photos waits). */
  storage!: ProviderState;
  /** Last hourly check of the map company with a key (its map and its search); off = only the free map. */
  map!: ProviderState;
}

@ApiTags('health')
@Controller('health')
@SkipThrottle({ ip: true, account: true })
export class HealthController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly providers: ProviderHealthService,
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
   * Readiness: the server can reach the database. Also shows the last captcha / email provider check (hourly). The hosting health check uses this before traffic
   * is switched to a new version (V5-19 zero-downtime deploy).
   */
  @Get('ready')
  @ApiOkResponse({ type: ReadyResponse })
  @ApiServiceUnavailableResponse({ type: ReadyResponse })
  async ready(): Promise<ReadyResponse> {
    const providers = this.providers.status();
    if (!(await this.database.ping())) {
      const down: ReadyResponse = { status: 'error', database: 'down', version: this.config.version, ...providers };
      throw new ServiceUnavailableException(down);
    }
    return { status: 'ok', database: 'ok', version: this.config.version, ...providers };
  }
}
