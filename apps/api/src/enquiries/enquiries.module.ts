import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CaptchaModule } from '../captcha/captcha.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { EnquiriesController } from './enquiries.controller.js';
import { EnquiriesService } from './enquiries.service.js';

/** Call, WhatsApp, enquiries and visits (V3-4, V3-5; Phase 3.7). */
@Module({ imports: [AuthModule, CaptchaModule, ListingsModule], controllers: [EnquiriesController], providers: [EnquiriesService], exports: [EnquiriesService] })
export class EnquiriesModule {}
