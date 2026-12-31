import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_CONFIG, type AppConfig } from './config.js';
import { DatabaseModule } from './database/database.module.js';
import { AppController } from './app/app.controller.js';
import { HealthController } from './health/health.controller.js';
import { ProviderHealthService } from './health/provider-health.service.js';
import { CaptchaModule } from './captcha/captcha.module.js';
import { MessagingModule } from './messaging/messaging.module.js';
import { AccountModule } from './account/account.module.js';
import { AdminModule } from './admin/admin.module.js';
import { CustomerModule } from './customer/customer.module.js';
import { EnquiriesModule } from './enquiries/enquiries.module.js';
import { AgreementRulesModule } from './agreements/agreement-rules.module.js';
import { AgreementsModule } from './agreements/agreements.module.js';
import { DeveloperModule } from './developer/developer.module.js';
import { StaffPanelModule } from './staff/staff-panel.module.js';
import { CareModule } from './care/care.module.js';
import { SupportContentModule } from './support-content/support-content.module.js';
import { ComplaintsModule } from './complaints/complaints.module.js';
import { TicketsModule } from './tickets/tickets.module.js';
import { PublicWordsInterceptor } from './words/public-words.interceptor.js';
import { BrandAdminModule, BrandModule } from './brand/brand.module.js';
import { TextsAdminModule, TextsModule } from './texts/texts.module.js';
import { WordsModule } from './words/words.module.js';
import { VendorModule } from './vendor/vendor.module.js';
import { BuilderModule } from './builder/builder.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { BrokerModule } from './broker/broker.module.js';
import { NewsModule } from './news/news.module.js';
import { HelpModule } from './help/help.module.js';
import { ListingsModule } from './listings/listings.module.js';
import { EventsModule } from './events/events.module.js';
import { FeaturedModule } from './featured/featured.module.js';
import { SiteModule } from './site/site.module.js';
import { AuthModule } from './auth/auth.module.js';
import { OtpModule } from './otp/otp.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';
import { SupportModule } from './support/support.module.js';
import { RateLimitGuard, throttlers } from './rate-limit/rate-limit.js';
import { AdminAuditInterceptor } from './audit/admin-audit.interceptor.js';
import { IdempotencyInterceptor } from './idempotency/idempotency.interceptor.js';
import { LiveEventsModule } from './live/live-events.js';
import { LiveModule } from './live/live.module.js';
import { StorageModule } from './storage/storage.module.js';
import { MapModule } from './map/map.module.js';
import { WatchModule } from './watch/watch.module.js';
import { FeaturesModule } from './features/features.module.js';
import { SiteFeatureGuard } from './features/site-feature.guard.js';
import { PaymentsModule } from './payments/payments.module.js';
import { TranslationModule } from './translation/translation.module.js';

@Module({})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      // Config is shared with every module (for example the database module).
      global: true,
      exports: [APP_CONFIG],
      imports: [
        // Per IP + per logged-in session for every route; stricter per-IP limits on login / OTP (@RateLimit).
        ThrottlerModule.forRoot(throttlers(config)),
        DatabaseModule,
        StorageModule,
        LiveEventsModule,
        OtpModule,
        AuthModule,
        AccountModule,
        AdminModule,
        CustomerModule,
        ListingsModule,
        EnquiriesModule,
        HelpModule,
        AgreementsModule,
        BrokerModule,
        BuilderModule,
        DeveloperModule,
        StaffPanelModule,
        CareModule,
        TicketsModule,
        ComplaintsModule,
        SupportContentModule,
        VendorModule,
        ReviewsModule,
        ProjectsModule,
        SiteModule,
        EventsModule,
        FeaturedModule,
        PaymentsModule,
        MapModule,
        CaptchaModule,
        MessagingModule,
        NewsModule,
        LiveModule,
        TranslationModule,
        WatchModule,
        FeaturesModule,
        AgreementRulesModule,
        SupportModule,
        WordsModule,
        TextsModule,
        TextsAdminModule,
        BrandModule,
        BrandAdminModule,
      ],
      controllers: [HealthController, AppController],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: APP_GUARD, useClass: RateLimitGuard },
        { provide: APP_GUARD, useClass: SiteFeatureGuard },
        // Every changing request of Super Admin / staff goes to the audit log (V5-24).
        { provide: APP_INTERCEPTOR, useClass: AdminAuditInterceptor },
        // Same Idempotency-Key again = the first answer again (CLAUDE.md section 21 point 6).
        { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
        { provide: APP_INTERCEPTOR, useClass: PublicWordsInterceptor },
        ProviderHealthService,
      ],
    };
  }
}
