import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { AdminProjectsController } from './admin-projects.controller.js';
import { AdminProjectsService } from './admin-projects.service.js';
import { CompanyReportsController } from './company-reports.controller.js';
import { CompanyReportsService } from './company-reports.service.js';
import { LeadsController } from './leads.controller.js';
import { LeadsService } from './leads.service.js';
import { MyProjectsController } from './my-projects.controller.js';
import { MyProjectsService } from './my-projects.service.js';
import { ProjectFilesService } from './project-files.service.js';
import { UnitsController } from './units.controller.js';
import { UnitsService } from './units.service.js';

/** Projects of the builders (P2 Project, from Phase 6.2). */
@Module({ imports: [AuthModule, ListingsModule], controllers: [MyProjectsController, AdminProjectsController, UnitsController, LeadsController, CompanyReportsController], providers: [UnitsService, LeadsService, CompanyReportsService, MyProjectsService, ProjectFilesService, AdminProjectsService], exports: [CompanyReportsService] })
export class ProjectsModule {}
