import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { TranslationModule } from '../translation/translation.module.js';
import { HelpContentController } from './help-content.controller.js';
import { HelpContentService } from './help-content.service.js';
import { SupportReportsController } from './support-reports.controller.js';
import { SupportReportsService } from './support-reports.service.js';

/** Help content, "known problem" and the reports of support (P7; Phase 9.10). */
@Module({ imports: [AuthModule, TranslationModule], controllers: [HelpContentController, SupportReportsController], providers: [HelpContentService, SupportReportsService] })
export class SupportContentModule {}
