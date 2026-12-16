import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_CONFIG, type AppConfig } from './config.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';
import { ProviderHealthService } from './health/provider-health.service.js';
import { CaptchaModule } from './captcha/captcha.module.js';
import { MessagingModule } from './messaging/messaging.module.js';
import { AuthModule } from './auth/auth.module.js';
import { OtpModule } from './otp/otp.module.js';

@Module({})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      // Config is shared with every module (for example the database module).
      global: true,
      exports: [APP_CONFIG],
      imports: [
        // Basic per-IP limit for every route; stricter limits are added per feature (login, OTP, inquiry).
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
        DatabaseModule,
        OtpModule,
        AuthModule,
        CaptchaModule,
        MessagingModule,
      ],
      controllers: [HealthController],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        ProviderHealthService,
      ],
    };
  }
}
