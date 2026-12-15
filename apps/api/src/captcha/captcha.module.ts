import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { CaptchaController } from './captcha.controller.js';
import { CaptchaService } from './captcha.service.js';
import { CAPTCHA_ADAPTERS, type CaptchaAdapter } from './captcha.types.js';
import { RecaptchaAdapter } from './recaptcha.adapter.js';
import { TurnstileAdapter } from './turnstile.adapter.js';

@Module({
  controllers: [CaptchaController],
  providers: [
    CaptchaService,
    {
      provide: CAPTCHA_ADAPTERS,
      inject: [APP_CONFIG],
      // Only providers whose keys are in the Environment Variables are available.
      useFactory: (config: AppConfig): CaptchaAdapter[] => [
        ...(config.captcha.turnstile ? [new TurnstileAdapter(config.captcha.turnstile)] : []),
        ...(config.captcha.recaptcha ? [new RecaptchaAdapter(config.captcha.recaptcha)] : []),
      ],
    },
  ],
  exports: [CaptchaService],
})
export class CaptchaModule {}
