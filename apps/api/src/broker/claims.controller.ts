import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { ForAPrivateLook } from '../auth/look.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { Feature } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type ClaimAnswer, type ClaimLine, ClaimsService, type CustomerClaimLine } from './claims.service.js';

class ClaimsQuery {
  @IsUUID()
  listingId!: string;
}
class ClaimBody extends ClaimsQuery {
  @IsUUID()
  customerId!: string;
}

/** Who registered a customer first for a property (V3-9; Phase 5.8). Only for the brokers who sell it. */
@ApiTags('broker')
@Controller('broker/claims')
@Feature('customers')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BROKER')
export class ClaimsController {
  constructor(private readonly claims: ClaimsService) {}

  @Get()
  @ForAPrivateLook()
  list(@CurrentMember() member: AuthMember, @Query() { listingId }: ClaimsQuery): Promise<{ may: boolean; total: number; items: ClaimLine[] }> {
    return this.claims.list(member, listingId);
  }

  @Get('customer/:id')
  @ForAPrivateLook()
  ofCustomer(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<{ items: CustomerClaimLine[] }> {
    return this.claims.ofCustomer(member, id);
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  register(@CurrentMember() member: AuthMember, @Body() { listingId, customerId }: ClaimBody): Promise<ClaimAnswer> {
    return this.claims.register(member, listingId, customerId);
  }
}
