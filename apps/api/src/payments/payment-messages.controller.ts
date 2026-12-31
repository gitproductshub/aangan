import { Controller, HttpCode, HttpStatus, Param, Post, type RawBodyRequest, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { IncomingMessage } from 'node:http';
import { PAYMENT_GATEWAYS, type PaymentGateway } from '@aangan/validation';
import { CompanyPayService } from './company-pay.service.js';
import { refusePayment } from './payment.errors.js';

const COMPANY = new Map<string, PaymentGateway>(PAYMENT_GATEWAYS.map((one) => [one.toLowerCase(), one]));

/** What Razorpay and Cashfree tell Aangan by themselves ("webhook", V5-17). No login: the signature of the company is the key. */
@ApiExcludeController()
@Controller('payment-messages')
export class PaymentMessagesController {
  constructor(private readonly company: CompanyPayService) {}

  @Post(':company')
  @HttpCode(HttpStatus.OK)
  async heard(@Param('company') name: string, @Req() { headers, rawBody }: RawBodyRequest<IncomingMessage>): Promise<{ ok: true }> {
    const provider = COMPANY.get(name);
    if (!provider || !rawBody) throw refusePayment('PAY_NOT_SIGNED', HttpStatus.UNAUTHORIZED);
    await this.company.heard(provider, { headers, raw: rawBody });
    return { ok: true };
  }
}
