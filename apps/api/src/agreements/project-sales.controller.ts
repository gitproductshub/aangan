import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { AlwaysOn, Feature, PanelPart } from '../features/feature.decorator.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { type CompanyBrokers, type CompanyDeal, DEAL_STATES, type DealLine, type DealState, ProjectSalesService, type SellerAnswer, type SellerCustomer } from './project-sales.service.js';

class CustomerBody {
  @IsUUID()
  customerId!: string;
}
class DealsQuery extends ListQuery {
  @IsOptional()
  @IsIn(DEAL_STATES)
  state?: DealState;
}

/** Whom brokers bring to the project of a builder or a developer, and the commission (P2, V3-8, V3-9; Phase 6.7, 7.10). No @Team: of a company only its owner reads commission. */
@ApiTags('agreements')
@Controller()
@Feature('brokers')
@UseGuards(SessionGuard, RolesGuard)
@Roles('BUILDER', 'DEVELOPER')
export class ProjectSalesController {
  constructor(private readonly sales: ProjectSalesService) {}

  @Get('agreements/:id/customers')
  @AlwaysOn()
  @Roles('BROKER')
  customers(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() page: ListQuery): Promise<ListPage<SellerCustomer>> {
    return this.sales.customers(member, id, page);
  }

  @Post('agreements/:id/customers')
  @PanelPart()
  @Roles('BROKER')
  @Idempotent()
  register(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Body() { customerId }: CustomerBody): Promise<SellerAnswer> {
    return this.sales.register(member, id, customerId);
  }

  @Post('agreements/:id/customers/:claim/give')
  @PanelPart()
  @Roles('BROKER')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async give(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('claim', ParseUUIDPipe) claim: string): Promise<void> {
    await this.sales.give(member, id, claim);
  }

  @Get('agreements/:id/deals')
  @AlwaysOn()
  @Roles('BROKER', 'BUILDER', 'DEVELOPER')
  dealsOf(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Query() page: ListQuery): Promise<ListPage<DealLine>> {
    return this.sales.dealsOf(member, id, page);
  }

  @Post('agreements/:id/deals/:deal/got')
  @AlwaysOn()
  @Roles('BROKER')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async got(@CurrentMember() member: AuthMember, @Param('id', ParseUUIDPipe) id: string, @Param('deal', ParseUUIDPipe) deal: string): Promise<void> {
    await this.sales.got(member, id, deal);
  }

  @Get('builder/brokers')
  brokers(@CurrentMember() member: AuthMember, @Query() page: ListQuery): Promise<CompanyBrokers> {
    return this.sales.brokers(member, page);
  }

  @Get('builder/deals')
  deals(@CurrentMember() member: AuthMember, @Query() { state, ...page }: DealsQuery): Promise<ListPage<CompanyDeal>> {
    return this.sales.deals(member, state, page);
  }

  @Post('builder/deals/:deal/paid')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async paid(@CurrentMember() member: AuthMember, @Param('deal', ParseUUIDPipe) deal: string): Promise<void> {
    await this.sales.paid(member, deal);
  }
}
