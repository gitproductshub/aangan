import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { AlertsService } from './alerts.service.js';
import { ApiUseService } from './api-use.service.js';
import { EmergencyController } from './emergency.controller.js';
import { GateService } from './gate.service.js';
import { WatchController } from './watch.controller.js';
import { WatchService } from './watch.service.js';

/** Global: the door of the API (rate-limit.ts) asks the gate on every request. */
@Global()
@Module({ imports: [AuthModule, ListingsModule], controllers: [WatchController, EmergencyController], providers: [GateService, AlertsService, ApiUseService, WatchService], exports: [GateService, ApiUseService] })
export class WatchModule {}
