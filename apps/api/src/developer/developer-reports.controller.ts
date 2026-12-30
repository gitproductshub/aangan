import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature, PanelPart } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { YearQuery } from '../projects/company-reports.controller.js';
import { type DeveloperBoard, type DeveloperReport, DeveloperReportsService } from './developer-reports.service.js';

/** Home and "Reports" of a developer (P3; Phase 7.9): of his own company, for nobody else. */
@ApiTags('developer')
@Controller('developer')
@PanelPart()
@UseGuards(SessionGuard, RolesGuard)
@Roles('DEVELOPER')
export class DeveloperReportsController {
  constructor(private readonly reports: DeveloperReportsService) {}

  @Get('dashboard')
  dashboard(@CurrentMember() member: AuthMember): Promise<DeveloperBoard> {
    return this.reports.board(member);
  }

  @Get('reports')
  @Feature('reports')
  report(@CurrentMember() member: AuthMember, @Query() { year }: YearQuery): Promise<DeveloperReport> {
    return this.reports.report(member, year);
  }
}
