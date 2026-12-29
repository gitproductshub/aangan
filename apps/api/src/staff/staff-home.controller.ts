import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type StaffToday, StaffTodayService } from './staff-today.service.js';

/** Every staff member, whatever the rights: the answer holds only what they open. */
@ApiTags('staff')
@Controller('staff')
@UseGuards(SessionGuard, RolesGuard)
@Roles('STAFF')
export class StaffHomeController {
  constructor(private readonly day: StaffTodayService) {}

  /** Home of the panel. */
  @Get('today')
  today(@CurrentMember() by: AuthMember): Promise<StaffToday> {
    return this.day.read(by);
  }
}
