import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlacesModule } from '../places/places.module.js';
import { PlansModule } from '../plans/plans.module.js';
import { TicketsModule } from '../tickets/tickets.module.js';
import { AdminPaymentController } from './admin-payment.controller.js';
import { BillClock } from './bill-clock.service.js';
import { BillsService } from './bills.service.js';
import { CashfreeAdapter } from './cashfree.adapter.js';
import { CompanyPayService } from './company-pay.service.js';
import { MyBillsController } from './my-bills.controller.js';
import { PaymentKeysService } from './payment-keys.service.js';
import { PaymentSettingsService } from './payment-settings.service.js';
import { PaymentCheckController } from './payment-check.controller.js';
import { PaymentCheckService } from './payment-check.service.js';
import { PaymentListService } from './payment-list.service.js';
import { PaymentMessagesController } from './payment-messages.controller.js';
import { PAYMENT_ADAPTERS } from './payment.types.js';
import { RazorpayAdapter } from './razorpay.adapter.js';

/** The money that comes to Aangan (V5-17/18): one service, and one adapter for each company. */
@Module({
  imports: [AuthModule, PlacesModule, PlansModule, TicketsModule],
  controllers: [AdminPaymentController, MyBillsController, PaymentCheckController, PaymentMessagesController],
  providers: [PaymentSettingsService, PaymentKeysService, CompanyPayService, BillsService, BillClock, PaymentCheckService, PaymentListService, { provide: PAYMENT_ADAPTERS, useValue: [new RazorpayAdapter(), new CashfreeAdapter()] }],
  exports: [PaymentSettingsService],
})
export class PaymentsModule {}
