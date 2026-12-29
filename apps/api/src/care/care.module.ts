import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CareController } from './care.controller.js';
import { CareService } from './care.service.js';
import { HelpService } from './help.service.js';

/** Support about one member (P7 "Member"; Part 9). */
@Module({ imports: [AuthModule], controllers: [CareController], providers: [CareService, HelpService] })
export class CareModule {}
