import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { HOME_NEWEST } from '@aangan/validation';
import { ReasonBody } from '../admin/members.controller.js';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { NEWEST, SiteHomeService } from './site-home.service.js';

class HomeBody extends ReasonBody {
  @IsIn(HOME_NEWEST)
  newest!: number;
}

@ApiTags('admin')
@Controller('admin/site-home')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class SiteHomeController {
  constructor(private readonly home: SiteHomeService) {}

  @Get()
  async view(): Promise<{ newest: number; standard: number }> {
    return { newest: await this.home.newest(), standard: NEWEST };
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Body() { newest, reason }: HomeBody): Promise<void> {
    await this.home.change(admin, newest, reason);
  }
}
