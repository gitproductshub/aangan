import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { SupportController, SupportRulesController } from './support.controller.js';
import { SupportRulesService } from './support-rules.service.js';

/** Global: every new ticket, wherever it comes from, asks when it has to be answered. */
@Global()
@Module({ imports: [AuthModule], controllers: [SupportController, SupportRulesController], providers: [SupportRulesService], exports: [SupportRulesService] })
export class SupportModule {}
