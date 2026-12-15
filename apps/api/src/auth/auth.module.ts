import { MessagingModule } from '../messaging/messaging.module.js';
import { LoginMethodService } from './login-method.service.js';
import { Module } from '@nestjs/common';
import { OtpModule } from '../otp/otp.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { LoginSessionSettingService } from './login-session.service.js';
import { SessionGuard } from './session.guard.js';

@Module({
  imports: [OtpModule, MessagingModule],
  controllers: [AuthController],
  providers: [AuthService, LoginSessionSettingService, LoginMethodService, SessionGuard],
  exports: [AuthService, LoginSessionSettingService, LoginMethodService, SessionGuard],
})
export class AuthModule {}
