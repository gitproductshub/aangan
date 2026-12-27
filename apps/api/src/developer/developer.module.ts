import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { AdminLandsController, LandsController } from './lands.controller.js';
import { LandsService } from './lands.service.js';
import { AdminLockerController, DeveloperLockerController, DeveloperLockerFilesController, LockerController } from './locker.controller.js';
import { LockerService } from './locker.service.js';
import { DeveloperPartnersController, PartnersController } from './partners.controller.js';
import { PartnersService } from './partners.service.js';
import { AdminProjectMoneyController, ProjectWorkController } from './project-work.controller.js';
import { ProjectWorkService } from './project-work.service.js';

/** The developer's own panel (Part 7). */
@Module({ imports: [AuthModule, ListingsModule], controllers: [LandsController, AdminLandsController, ProjectWorkController, AdminProjectMoneyController, DeveloperLockerController, DeveloperLockerFilesController, LockerController, AdminLockerController, PartnersController, DeveloperPartnersController], providers: [LandsService, ProjectWorkService, LockerService, PartnersService] })
export class DeveloperModule {}
