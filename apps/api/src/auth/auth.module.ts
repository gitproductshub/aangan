import { Module } from '@nestjs/common';
import { OtpModule } from '../otp/otp.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { LoginSessionSettingService } from './login-session.service.js';
import { SessionGuard } from './session.guard.js';

@Module({
  imports: [OtpModule],
  controllers: [AuthController],
  providers: [AuthService, LoginSessionSettingService, SessionGuard],
  exports: [AuthService, LoginSessionSettingService, SessionGuard],
})
export class AuthModule {}
