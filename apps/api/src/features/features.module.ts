import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { FeaturesAdminService } from './features-admin.service.js';
import { FeaturesController } from './features.controller.js';
import { FeaturesService } from './features.service.js';

/** Global: `RolesGuard` asks on every request of a member. */
@Global()
@Module({ imports: [AuthModule], controllers: [FeaturesController], providers: [FeaturesService, FeaturesAdminService], exports: [FeaturesService, FeaturesAdminService] })
export class FeaturesModule {}
