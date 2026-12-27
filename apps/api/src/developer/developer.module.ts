import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AdminLandsController, LandsController } from './lands.controller.js';
import { LandsService } from './lands.service.js';
import { AdminProjectMoneyController, ProjectWorkController } from './project-work.controller.js';
import { ProjectWorkService } from './project-work.service.js';

/** The developer's own panel (Part 7). */
@Module({ imports: [AuthModule], controllers: [LandsController, AdminLandsController, ProjectWorkController, AdminProjectMoneyController], providers: [LandsService, ProjectWorkService] })
export class DeveloperModule {}
