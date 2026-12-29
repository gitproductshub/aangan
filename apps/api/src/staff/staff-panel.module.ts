import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { TicketsModule } from '../tickets/tickets.module.js';
import { StaffHomeController } from './staff-home.controller.js';
import { StaffTodayService } from './staff-today.service.js';

/** The Support / Staff panel (Part 9). */
@Module({ imports: [AuthModule, TicketsModule], controllers: [StaffHomeController], providers: [StaffTodayService] })
export class StaffPanelModule {}
