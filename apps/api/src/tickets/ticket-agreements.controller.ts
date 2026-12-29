import { Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsPositive, Max } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { OrStaffWith, Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanLines, IsTicketText } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type AgreementForStaff, TicketAgreementsService } from './ticket-agreements.service.js';

class AskBody {
  /** "AG-00012" is 12. */
  @IsInt()
  @IsPositive()
  @Max(999_999_999)
  number!: number;

  @CleanLines()
  @IsTicketText()
  words!: string;
}
class AnswerBody {
  @IsBoolean()
  allow!: boolean;
}

/** The record of an agreement in a dispute (V4-6; Phase 9.11): staff ask and read, only Super Admin says yes. */
@ApiTags('support')
@Controller('tickets/:id/agreements')
@UseGuards(SessionGuard, RolesGuard)
export class TicketAgreementsController {
  constructor(private readonly agreements: TicketAgreementsService) {}

  @Post()
  @Roles()
  @OrStaffWith('tickets.work')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  ask(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { number, words }: AskBody): Promise<void> {
    return this.agreements.ask(by, id, number, words);
  }

  @Post(':ask/answer')
  @Roles('SUPER_ADMIN')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  answer(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('ask', ParseUUIDPipe) ask: string, @Body() { allow }: AnswerBody): Promise<void> {
    return this.agreements.answer(by, id, ask, allow);
  }

  /** Not kept for a repeat: each look is written down. */
  @Post(':ask/open')
  @Roles()
  @OrStaffWith('tickets.work')
  @HttpCode(HttpStatus.OK)
  open(@CurrentMember() by: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('ask', ParseUUIDPipe) ask: string): Promise<AgreementForStaff> {
    return this.agreements.open(by, id, ask);
  }
}
