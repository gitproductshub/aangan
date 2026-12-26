import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { BrokerProfileController } from './broker-profile.controller.js';
import { BrokerProfileService } from './broker-profile.service.js';

/** The broker's own panel (Part 5). */
@Module({ imports: [AuthModule, ListingsModule], controllers: [BrokerProfileController], providers: [BrokerProfileService] })
export class BrokerModule {}
