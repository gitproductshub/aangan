import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { OtpModule } from '../otp/otp.module.js';
import { CareController } from './care.controller.js';
import { CareService } from './care.service.js';
import { HelpService } from './help.service.js';

/** Support about one member (P7 "Member"; Part 9). */
@Module({ imports: [AuthModule, OtpModule], controllers: [CareController], providers: [CareService, HelpService] })
export class CareModule {}
