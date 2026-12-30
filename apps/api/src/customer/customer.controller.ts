import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn } from 'class-validator';
import { CUSTOMER_KINDS, CUSTOMER_MODES, type CustomerKind, type CustomerMode } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { PanelPart } from '../features/feature.decorator.js';
import { ForALook } from '../auth/look.service.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText, IsCity } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { CustomerService, type CustomerStart } from './customer.service.js';
import { type CustomerBoard, CustomerHomeService } from './home.service.js';

class ModeBody {
  @IsIn(CUSTOMER_MODES)
  mode!: CustomerMode;
}
class AnswersBody extends ModeBody {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CUSTOMER_KINDS.length)
  @ArrayUnique()
  @IsIn(CUSTOMER_KINDS, { each: true })
  kinds!: CustomerKind[];

  @CleanText()
  @IsCity()
  city!: string;
}
class StartResponse implements CustomerStart {
  guide!: boolean;
  kinds!: CustomerKind[];
  mode!: CustomerMode;
  city!: string | null;
  phoneMasked!: string | null;
}

/** The customer's own panel (P5; Phase 3.1). Every route works only on the logged-in customer. */
@ApiTags('customer')
@Controller('customer')
@PanelPart()
@UseGuards(SessionGuard, RolesGuard)
@Roles('CUSTOMER')
export class CustomerController {
  constructor(
    private readonly customer: CustomerService,
    private readonly home: CustomerHomeService,
  ) {}

  @Get('start')
  @ApiOkResponse({ type: StartResponse })
  @ForALook()
  start(@CurrentMember() member: AuthMember): Promise<CustomerStart> {
    return this.customer.start(member);
  }

  /** The numbers and short lists of Home (Phase 3.10). */
  @Get('home')
  board(@CurrentMember() member: AuthMember): Promise<CustomerBoard> {
    return this.home.board(member);
  }

  @Post('answers')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async answers(@CurrentMember() member: AuthMember, @Body() body: AnswersBody): Promise<void> {
    await this.customer.answer(member, body);
  }

  @Post('mode')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async mode(@CurrentMember() member: AuthMember, @Body() body: ModeBody): Promise<void> {
    await this.customer.setMode(member, body.mode);
  }
}
