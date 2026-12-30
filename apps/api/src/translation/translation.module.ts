import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { GeminiAdapter } from './gemini.adapter.js';
import { AzureAdapter } from './azure.adapter.js';
import { TRANSLATION_ADAPTERS, TranslationService } from './translation.service.js';
import type { TranslationAdapter } from './translation.types.js';

@Module({
  providers: [
    TranslationService,
    {
      provide: TRANSLATION_ADAPTERS,
      inject: [APP_CONFIG],
      // Only companies whose keys are in the Environment Variables are available.
      useFactory: (config: AppConfig): TranslationAdapter[] => [
        ...(config.translation ? [new GeminiAdapter(config.translation)] : []),
        ...(config.azureTranslate ? [new AzureAdapter(config.azureTranslate)] : []),
      ],
    },
  ],
  exports: [TranslationService],
})
export class TranslationModule {}
