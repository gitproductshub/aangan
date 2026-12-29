import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { DeveloperReportsController } from './developer-reports.controller.js';
import { DeveloperReportsService } from './developer-reports.service.js';
import { AdminLandsController, LandsController } from './lands.controller.js';
import { LandsService } from './lands.service.js';
import { AdminLockerController, DeveloperLockerController, DeveloperLockerFilesController, LockerController, StaffLockerController } from './locker.controller.js';
import { LockerService } from './locker.service.js';
import { DeveloperPartnersController, PartnersController } from './partners.controller.js';
import { PartnersService } from './partners.service.js';
import { AdminProjectMoneyController, ProjectWorkController } from './project-work.controller.js';
import { ProjectWorkService } from './project-work.service.js';

/** The developer's own panel (Part 7). */
@Module({ imports: [AuthModule, ListingsModule, ProjectsModule], controllers: [LandsController, AdminLandsController, ProjectWorkController, AdminProjectMoneyController, DeveloperLockerController, DeveloperLockerFilesController, LockerController, AdminLockerController, StaffLockerController, PartnersController, DeveloperPartnersController, DeveloperReportsController], providers: [LandsService, ProjectWorkService, LockerService, PartnersService, DeveloperReportsService] })
export class DeveloperModule {}
