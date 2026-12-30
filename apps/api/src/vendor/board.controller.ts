import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { PanelPart } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { BoardService, type VendorBoard } from './board.service.js';

/** Home of a vendor (P6; Phase 8.8): of his own shop, for nobody else. */
@ApiTags('vendor')
@Controller('vendor/dashboard')
@PanelPart()
@UseGuards(SessionGuard, RolesGuard)
@Roles('VENDOR')
export class BoardController {
  constructor(private readonly board: BoardService) {}

  @Get()
  read(@CurrentMember() member: AuthMember): Promise<VendorBoard> {
    return this.board.read(member);
  }
}
