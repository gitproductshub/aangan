import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard, Team } from '../auth/roles.guard.js';
import { Feature, PanelPart } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type CompanyBoard, type CompanyReport, CompanyReportsService } from './company-reports.service.js';

export class YearQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2999)
  year?: number;
}

/** Home and "Sales report" of a builder's company (P2 "Lead aur sales"; Phase 6.9). */
@ApiTags('builder')
@Controller('builder')
@PanelPart()
@UseGuards(SessionGuard, RolesGuard)
@Roles('BUILDER')
@Team('MANAGER')
export class CompanyReportsController {
  constructor(private readonly reports: CompanyReportsService) {}

  /** Sales: only the customers and visits that are his; no sums of the company. */
  @Get('dashboard')
  @Team('MANAGER', 'SALES')
  dashboard(@CurrentMember() member: AuthMember): Promise<CompanyBoard> {
    return this.reports.board(member);
  }

  @Get('reports')
  @Feature('reports')
  report(@CurrentMember() member: AuthMember, @Query() { year }: YearQuery): Promise<CompanyReport> {
    return this.reports.report(member, year);
  }
}
