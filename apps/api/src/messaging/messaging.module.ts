import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { MessagingService } from './messaging.service.js';
import { EMAIL_ADAPTER, PHONE_ADAPTERS, type PhoneMessageAdapter } from './messaging.types.js';
import { SmtpEmailAdapter } from './smtp.adapter.js';

@Module({
  providers: [
    MessagingService,
    {
      provide: EMAIL_ADAPTER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => (config.smtp ? new SmtpEmailAdapter(config.smtp) : null),
    },
    // No SMS / WhatsApp provider is connected yet (owner: not now). Phone OTP stays OFF.
    { provide: PHONE_ADAPTERS, useValue: [] satisfies PhoneMessageAdapter[] },
  ],
  exports: [MessagingService],
})
export class MessagingModule {}
