import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type GatewayKeys, LIMITS, PAYMENT_GATEWAYS, PAYMENT_MODES, PAYMENT_PROVIDERS, type PaymentGateway, type PaymentMode, type PaymentProvider } from '@aangan/validation';
import { Type } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText, Trim } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { CompanyPayService } from './company-pay.service.js';
import { PaymentKeysService } from './payment-keys.service.js';
import { type PaymentSettings, PaymentSettingsService } from './payment-settings.service.js';

class UpiBody {
  @Trim()
  @IsString()
  @MaxLength(LIMITS.upiId)
  id!: string;

  @CleanText()
  @IsString()
  @MaxLength(LIMITS.upiName)
  name!: string;
}
class MethodBody {
  @IsIn(PAYMENT_PROVIDERS)
  provider!: PaymentProvider;

  @IsIn(PAYMENT_MODES)
  mode!: PaymentMode;
}
class ChangeBody {
  @IsOptional()
  @ValidateNested()
  @Type(() => MethodBody)
  method?: MethodBody;

  @IsOptional()
  @ValidateNested()
  @Type(() => UpiBody)
  upi?: UpiBody;
}
class CompanyBody {
  @IsIn(PAYMENT_GATEWAYS)
  provider!: PaymentGateway;

  @IsIn(PAYMENT_MODES)
  mode!: PaymentMode;
}
class KeysBody extends CompanyBody implements GatewayKeys {
  @Trim()
  @IsString()
  @MaxLength(LIMITS.gatewayKey)
  id!: string;

  @Trim()
  @IsString()
  @MaxLength(LIMITS.gatewayKey)
  secret!: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(LIMITS.gatewayKey)
  webhook?: string;
}

/** Settings > Payment (V5-17, locked screen; Phase 11.3): only Super Admin, never staff. */
@ApiTags('admin')
@Controller('admin/payment')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AdminPaymentController {
  constructor(
    private readonly settings: PaymentSettingsService,
    private readonly keys: PaymentKeysService,
    private readonly company: CompanyPayService,
  ) {}

  @Get()
  all(): Promise<PaymentSettings> {
    return this.settings.all();
  }

  @Get('qr')
  qr(@Query() { id, name }: UpiBody): Promise<{ svg: string }> {
    return this.settings.qr({ id, name });
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Body() { method, upi }: ChangeBody): Promise<void> {
    await this.settings.change(admin, { ...(method && { method: { ...method } }), ...(upi && { upi: { ...upi } }) });
  }

  /** They go in and never come out again. */
  @Post('keys')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async save(@CurrentMember() admin: AuthMember, @Body() { provider, mode, ...keys }: KeysBody): Promise<void> {
    await this.keys.save(admin, provider, mode, keys);
  }

  /** "Rs 1 test payment": the page of the company where he pays it. */
  @Post('test')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  test(@CurrentMember() admin: AuthMember, @Body() { provider, mode }: CompanyBody): Promise<{ url: string }> {
    return this.company.startTest(admin, provider, mode);
  }
  /** Back from there: did it go through? */
  @Post('tested')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  tested(@Body() { provider, mode }: CompanyBody): Promise<{ tested: boolean }> {
    return this.company.testDone(provider, mode);
  }
}
