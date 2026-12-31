import type { GatewayKeys, PaymentMode } from '@aangan/validation';
import { askGateway } from './ask-gateway.js';
import type { PaymentAdapter } from './payment.types.js';

const API: Record<PaymentMode, string> = { TEST: 'https://sandbox.cashfree.com/pg', LIVE: 'https://api.cashfree.com/pg' };
const VERSION = '2023-08-01';

/** Cashfree Payments (https://github.com/cashfree/cashfree-pg-sdk-nodejs). Testing and live are two different addresses. */
export class CashfreeAdapter implements PaymentAdapter {
  readonly id = 'CASHFREE';

  async check(mode: PaymentMode, keys: GatewayKeys): Promise<void> {
    // An order that nobody has: with right keys the answer is "not found", with wrong ones "not allowed".
    await askGateway('Cashfree', `${API[mode]}/orders/aangan-key-check`, { headers: head(keys) }, [400, 404]);
  }
}
const head = ({ id, secret }: GatewayKeys) => ({ 'x-client-id': id, 'x-client-secret': secret, 'x-api-version': VERSION });
