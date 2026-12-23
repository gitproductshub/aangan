import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { GoogleTranslateAdapter } from './google-translate.adapter.js';
import { TRANSLATION_ADAPTER, TranslationService } from './translation.service.js';
import type { TranslationAdapter } from './translation.types.js';

@Module({
  providers: [
    TranslationService,
    {
      provide: TRANSLATION_ADAPTER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): TranslationAdapter | null => (config.translation ? new GoogleTranslateAdapter(config.translation) : null),
    },
  ],
  exports: [TranslationService],
})
export class TranslationModule {}
