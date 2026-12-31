import { createHmac } from 'node:crypto';
import type { GatewayKeys, PaymentMode } from '@aangan/validation';
import { askGateway, askJson, pageOf, sameSignature } from './ask-gateway.js';
import type { GatewayMessage, PaymentAdapter, PayPageAt, PayPageOrder, PayPageState } from './payment.types.js';

const API = 'https://api.razorpay.com/v1';
const LINKS = `${API}/payment_links`;
/** Its short addresses, and its own. */
const HOSTS = ['rzp.io', 'razorpay.com'];
const ID = /^plink_\w{4,40}$/;

/**
 * Razorpay (https://github.com/razorpay/razorpay-node; payment links: resources/paymentLink). One address for both modes: the key itself is for testing or live.
 * A "payment link" is a page of the company, so no script of it ever runs inside Aangan.
 */
export class RazorpayAdapter implements PaymentAdapter {
  readonly id = 'RAZORPAY';

  async check(_mode: PaymentMode, keys: GatewayKeys): Promise<void> {
    await askGateway('Razorpay', `${API}/orders?count=1`, { headers: head(keys) });
  }

  async open(_mode: PaymentMode, keys: GatewayKeys, { key, paise, text, backTo, until }: PayPageOrder): Promise<PayPageAt> {
    const order = {
      amount: paise,
      currency: 'INR',
      accept_partial: false,
      reference_id: key,
      description: text,
      expire_by: Math.floor(until.getTime() / 1000),
      reminder_enable: false,
      notify: { sms: false, email: false },
      callback_url: backTo,
      callback_method: 'get',
    };
    const { status, body } = await askJson('Razorpay', LINKS, { method: 'POST', headers: { ...head(keys), 'Content-Type': 'application/json' }, body: JSON.stringify(order) }, [400]);
    if (status !== 400) return linkOf(body);
    // Made a moment ago and the answer got lost: the same one again.
    const { body: found } = await askJson('Razorpay', `${LINKS}?reference_id=${encodeURIComponent(key)}`, { headers: head(keys) });
    const links = Array.isArray(found.payment_links) ? (found.payment_links as Record<string, unknown>[]) : [];
    return linkOf(links.find((link) => link.reference_id === key && link.amount === paise) ?? {});
  }

  async look(_mode: PaymentMode, keys: GatewayKeys, ref: string): Promise<PayPageState> {
    const { body } = await askJson('Razorpay', `${LINKS}/${encodeURIComponent(ref)}`, { headers: head(keys) });
    if (body.status === 'cancelled' || body.status === 'expired') return { state: 'over' };
    if (body.status !== 'paid' || body.currency !== 'INR') return { state: 'open' };
    const payments = (Array.isArray(body.payments) ? body.payments : [body.payments]) as ({ payment_id?: unknown; status?: unknown } | null)[];
    const paid = payments.find((p) => p?.status === 'captured')?.payment_id;
    return typeof paid === 'string' && Number.isInteger(body.amount_paid) ? { state: 'paid', transactionId: paid, paise: body.amount_paid as number } : { state: 'open' };
  }

  async close(_mode: PaymentMode, keys: GatewayKeys, ref: string): Promise<void> {
    await askGateway('Razorpay', `${LINKS}/${encodeURIComponent(ref)}/cancel`, { method: 'POST', headers: head(keys) }, [400]);
  }

  /** Signed with a secret of its own, over the body as it came. */
  signed({ webhook }: GatewayKeys, { headers, raw }: GatewayMessage): string | null {
    return webhook ? sameSignature(headers['x-razorpay-signature'], createHmac('sha256', webhook).update(raw).digest('hex')) : null;
  }

  about(body: unknown): string | null {
    const id = (body as { payload?: { payment_link?: { entity?: { id?: unknown } } } } | null)?.payload?.payment_link?.entity?.id;
    return typeof id === 'string' && ID.test(id) ? id : null;
  }
}
const head = ({ id, secret }: GatewayKeys) => ({ Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}` });
function linkOf({ id, short_url }: Record<string, unknown>): PayPageAt {
  return { ref: typeof id === 'string' && ID.test(id) ? id : '', url: pageOf('Razorpay', typeof id === 'string' && ID.test(id) ? short_url : null, HOSTS) };
}
