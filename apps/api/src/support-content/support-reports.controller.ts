import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { REPORT_DAYS, type ReportDays } from '@aangan/validation';
import { Type } from 'class-transformer';
import { IsIn } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type SupportReport, SupportReportsService } from './support-reports.service.js';

class ReportQuery {
  @Type(() => Number)
  @IsIn(REPORT_DAYS)
  days!: ReportDays;
}

/** Staff > "Reports" (P7 "Quality aur reports"; Phase 9.10): who works on tickets or complaints sees his own work, the lead and the Analyst the team. */
@ApiTags('support')
@Controller('support-reports')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
@OrStaffWith('reports.view', 'tickets.lead', 'tickets.work', 'complaints.work')
export class SupportReportsController {
  constructor(private readonly reports: SupportReportsService) {}

  @Get()
  read(@CurrentMember() by: AuthMember, @Query() { days }: ReportQuery): Promise<SupportReport> {
    return this.reports.read(by, days);
  }
}
