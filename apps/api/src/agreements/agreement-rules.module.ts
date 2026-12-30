import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AgreementRulesController } from './agreement-rules.controller.js';
import { AgreementRulesService } from './agreement-rules.service.js';

/** Global: who is logged in also hears which kinds of agreement are off (`auth/session`). */
@Global()
@Module({ imports: [AuthModule], controllers: [AgreementRulesController], providers: [AgreementRulesService], exports: [AgreementRulesService] })
export class AgreementRulesModule {}
