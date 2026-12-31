import type { GatewayKeys, PaymentMode } from '@aangan/validation';
import { askGateway } from './ask-gateway.js';
import type { PaymentAdapter } from './payment.types.js';

const API = 'https://api.razorpay.com/v1';

/** Razorpay (https://github.com/razorpay/razorpay-node). One address for both modes: the key itself is for testing or live. */
export class RazorpayAdapter implements PaymentAdapter {
  readonly id = 'RAZORPAY';

  async check(_mode: PaymentMode, keys: GatewayKeys): Promise<void> {
    await askGateway('Razorpay', `${API}/orders?count=1`, { headers: head(keys) });
  }
}
const head = ({ id, secret }: GatewayKeys) => ({ Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}` });
