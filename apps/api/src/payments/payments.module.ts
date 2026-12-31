import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlansModule } from '../plans/plans.module.js';
import { AdminPaymentController } from './admin-payment.controller.js';
import { CashfreeAdapter } from './cashfree.adapter.js';
import { PaymentKeysService } from './payment-keys.service.js';
import { PaymentSettingsService } from './payment-settings.service.js';
import { PAYMENT_ADAPTERS } from './payment.types.js';
import { RazorpayAdapter } from './razorpay.adapter.js';

/** The money that comes to Aangan (V5-17/18): one service, and one adapter for each company. */
@Module({
  imports: [AuthModule, PlansModule],
  controllers: [AdminPaymentController],
  providers: [PaymentSettingsService, PaymentKeysService, { provide: PAYMENT_ADAPTERS, useValue: [new RazorpayAdapter(), new CashfreeAdapter()] }],
  exports: [PaymentSettingsService],
})
export class PaymentsModule {}
