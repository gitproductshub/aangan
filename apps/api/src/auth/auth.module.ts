import { Module } from '@nestjs/common';
import { CaptchaModule } from '../captcha/captcha.module.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { MessagingModule } from '../messaging/messaging.module.js';
import { OtpModule } from '../otp/otp.module.js';
import { PolicyModule } from '../policy/policy.module.js';
import { AuthController, GOOGLE_OAUTH } from './auth.controller.js';
import { GoogleOAuth } from './google-oauth.js';
import { LoginMethodService } from './login-method.service.js';
import { AuthService } from './auth.service.js';
import { LoginSessionSettingService } from './login-session.service.js';
import { SessionGuard } from './session.guard.js';
import { HoldsService } from './holds.service.js';
import { DeviceLimitService } from './device-limit.service.js';
import { DemoSettingService } from './demo-setting.service.js';
import { SuperAdminBootstrap } from './super-admin-bootstrap.js';
import { LookService } from './look.service.js';
import { NoticesService } from './notices.service.js';
import { TestPanelService } from './test-panel.service.js';
import { TwoFactorService } from './two-factor.service.js';
import { RegistrationService } from './registration.service.js';

@Module({
  imports: [OtpModule, MessagingModule, CaptchaModule, PolicyModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    RegistrationService,
    DemoSettingService,
    DeviceLimitService,
    LoginSessionSettingService,
    LoginMethodService,
    TwoFactorService,
    HoldsService,
    TestPanelService,
    LookService,
    NoticesService,
    SuperAdminBootstrap,
    SessionGuard,
    {
      provide: GOOGLE_OAUTH,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): GoogleOAuth | null =>
        config.google ? new GoogleOAuth(config.google, config.hashSecret) : null,
    },
  ],
  exports: [AuthService, DemoSettingService, DeviceLimitService, LoginSessionSettingService, LoginMethodService, TwoFactorService, HoldsService, TestPanelService, LookService, SessionGuard, GOOGLE_OAUTH],
})
export class AuthModule {}
