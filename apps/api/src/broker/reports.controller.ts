import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature, PanelPart } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type BrokerDashboard, type BrokerReport, type Period, PERIODS, ReportsService } from './reports.service.js';

class YearQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2999)
  year?: number;
}
class DashboardQuery extends YearQuery {
  @IsOptional()
  @IsIn(PERIODS)
  period?: Period;
}

/** Home and the report of a broker (Phase 5.9). */
@ApiTags('broker')
@Controller('broker')
@PanelPart()
@UseGuards(SessionGuard, RolesGuard)
@Roles('BROKER')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('dashboard')
  dashboard(@CurrentMember() member: AuthMember, @Query() { period = 'month', year }: DashboardQuery): Promise<BrokerDashboard> {
    return this.reports.dashboard(member, period, year);
  }

  @Get('reports')
  @Feature('reports')
  report(@CurrentMember() member: AuthMember, @Query() { year }: YearQuery): Promise<BrokerReport> {
    return this.reports.report(member, year);
  }
}
