import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { OtpModule } from '../otp/otp.module.js';
import { CareController } from './care.controller.js';
import { CareService } from './care.service.js';
import { FollowUpController } from './follow-up.controller.js';
import { FollowUpService } from './follow-up.service.js';
import { HelpService } from './help.service.js';

/** Support about one member (P7 "Member"; Part 9). */
@Module({ imports: [AuthModule, OtpModule], controllers: [CareController, FollowUpController], providers: [CareService, FollowUpService, HelpService] })
export class CareModule {}
