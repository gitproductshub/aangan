import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { StaffHomeController } from './staff-home.controller.js';
import { StaffHomeService } from './staff-home.service.js';

/** The Support / Staff panel (Part 9). */
@Module({ imports: [AuthModule], controllers: [StaffHomeController], providers: [StaffHomeService] })
export class StaffPanelModule {}
