import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { MessagingService } from './messaging.service.js';
import { EMAIL_ADAPTERS, type EmailAdapter, PHONE_ADAPTERS, type PhoneMessageAdapter } from './messaging.types.js';
import { SmtpEmailAdapter } from './smtp.adapter.js';

@Module({
  providers: [
    MessagingService,
    {
      provide: EMAIL_ADAPTERS,
      inject: [APP_CONFIG],
      // Only providers whose keys are in the Environment Variables are available.
      useFactory: ({ email }: AppConfig): EmailAdapter[] => [
        ...(email.smtp ? [new SmtpEmailAdapter('smtp', email.smtp)] : []),
        ...(email.brevo ? [new SmtpEmailAdapter('brevo', email.brevo)] : []),
      ],
    },
    // No SMS / WhatsApp provider is connected yet (owner: not now). Phone OTP stays OFF.
    { provide: PHONE_ADAPTERS, useValue: [] satisfies PhoneMessageAdapter[] },
  ],
  exports: [MessagingService],
})
export class MessagingModule {}
