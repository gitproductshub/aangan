import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MessagingModule } from '../messaging/messaging.module.js';
import { OtpModule } from '../otp/otp.module.js';
import { PolicyModule } from '../policy/policy.module.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';
import { MyDataService } from './my-data.service.js';
import { PhoneChangeService } from './phone-change.service.js';
import { ReraService } from './rera.service.js';

@Module({
  imports: [AuthModule, OtpModule, MessagingModule, PolicyModule],
  controllers: [AccountController],
  providers: [AccountService, MyDataService, PhoneChangeService, ReraService],
  exports: [PhoneChangeService, ReraService],
})
export class AccountModule {}
