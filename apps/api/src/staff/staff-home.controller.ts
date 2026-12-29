import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { StaffHomeService, type StaffNumbers } from './staff-home.service.js';

class StaffNumbersResponse implements StaffNumbers {
  phones?: number;
  rera?: number;
  shops?: number;
  tickets?: number;
  listings?: number;
  checks?: number;
}

/** Every staff member, whatever the rights: the answer holds only what they open. */
@ApiTags('staff')
@Controller('staff')
@UseGuards(SessionGuard, RolesGuard)
@Roles('STAFF')
export class StaffHomeController {
  constructor(private readonly home: StaffHomeService) {}

  @Get('numbers')
  @ApiOkResponse({ type: StaffNumbersResponse })
  numbers(@CurrentMember() by: AuthMember): Promise<StaffNumbers> {
    return this.home.numbers(by);
  }
}
