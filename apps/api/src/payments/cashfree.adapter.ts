import { createHmac } from 'node:crypto';
import type { GatewayKeys, PaymentMode } from '@aangan/validation';
import { askGateway, askJson, pageOf, sameSignature } from './ask-gateway.js';
import type { GatewayMessage, PaymentAdapter, PayPageAt, PayPageOrder, PayPageState } from './payment.types.js';

const API: Record<PaymentMode, string> = { TEST: 'https://sandbox.cashfree.com/pg', LIVE: 'https://api.cashfree.com/pg' };
const VERSION = '2023-08-01';
/** A message is as old as that at most: an old one caught on its way is worth nothing. */
const FRESH_MS = 5 * 60_000;

/**
 * Cashfree Payments (https://github.com/cashfree/cashfree-pg-sdk-nodejs; payment links: CreateLinkRequest, LinkEntity). Testing and live are two different addresses.
 * A "payment link" is a page of the company, so no script of it ever runs inside Aangan.
 */
export class CashfreeAdapter implements PaymentAdapter {
  readonly id = 'CASHFREE';

  async check(mode: PaymentMode, keys: GatewayKeys): Promise<void> {
    // An order that nobody has: with right keys the answer is "not found", with wrong ones "not allowed".
    await askGateway('Cashfree', `${API[mode]}/orders/aangan-key-check`, { headers: head(keys) }, [400, 404]);
  }

  async open(mode: PaymentMode, keys: GatewayKeys, { key, paise, text, name, phone, backTo, messagesTo, until }: PayPageOrder): Promise<PayPageAt> {
    const order = {
      link_id: key,
      link_amount: paise / 100,
      link_currency: 'INR',
      link_purpose: text,
      customer_details: { customer_phone: phone, customer_name: name },
      link_partial_payments: false,
      link_auto_reminders: false,
      link_notify: { send_sms: false, send_email: false },
      link_expiry_time: until.toISOString(),
      // It takes only a safe address.
      link_meta: { return_url: backTo, ...(messagesTo.startsWith('https:') && { notify_url: messagesTo }) },
    };
    const made = await askJson('Cashfree', `${API[mode]}/links`, { method: 'POST', headers: { ...head(keys), 'Content-Type': 'application/json' }, body: JSON.stringify(order) }, [400, 409]);
    // Made a moment ago and the answer got lost: the same one again.
    const link = made.status === 400 || made.status === 409 ? (await askJson('Cashfree', linkAt(mode, key), { headers: head(keys) })).body : made.body;
    return { ref: key, url: pageOf('Cashfree', link.link_id === key && toPaise(link.link_amount) === paise ? link.link_url : null, ['cashfree.com']) };
  }

  async look(mode: PaymentMode, keys: GatewayKeys, ref: string): Promise<PayPageState> {
    const { body } = await askJson('Cashfree', linkAt(mode, ref), { headers: head(keys) });
    if (body.link_status === 'CANCELLED' || body.link_status === 'EXPIRED') return { state: 'over' };
    if (body.link_status !== 'PAID' || body.link_currency !== 'INR') return { state: 'open' };
    const res = await askGateway('Cashfree', `${linkAt(mode, ref)}/orders?status=PAID`, { headers: head(keys) });
    const orders: unknown = await res.json().catch(() => null);
    const paid = (Array.isArray(orders) ? (orders as { order_id?: unknown; order_status?: unknown }[]) : []).find((o) => o.order_status === 'PAID')?.order_id;
    const paise = toPaise(body.link_amount_paid);
    return typeof paid === 'string' && paise !== null ? { state: 'paid', transactionId: paid, paise } : { state: 'open' };
  }

  async close(mode: PaymentMode, keys: GatewayKeys, ref: string): Promise<void> {
    await askGateway('Cashfree', `${linkAt(mode, ref)}/cancel`, { method: 'POST', headers: head(keys) }, [400, 409]);
  }

  /** Signed with the Secret Key, over the time and the body as it came. */
  signed({ secret }: GatewayKeys, { headers, raw }: GatewayMessage, now: number): string | null {
    const at = headers['x-webhook-timestamp'];
    if (typeof at !== 'string' || !/^\d{10,13}$/.test(at)) return null;
    const sent = Number(at) * (at.length > 10 ? 1 : 1000);
    if (Math.abs(now - sent) > FRESH_MS) return null;
    return sameSignature(headers['x-webhook-signature'], createHmac('sha256', secret).update(at).update(raw).digest('base64'));
  }

  about(body: unknown): string | null {
    const id = (body as { data?: { link_id?: unknown } } | null)?.data?.link_id;
    return typeof id === 'string' && /^[\w-]{1,50}$/.test(id) ? id : null;
  }
}
const head = ({ id, secret }: GatewayKeys) => ({ 'x-client-id': id, 'x-client-secret': secret, 'x-api-version': VERSION });
const linkAt = (mode: PaymentMode, ref: string) => `${API[mode]}/links/${encodeURIComponent(ref)}`;
/** Rupees with a point into whole paise; also when they come as a text. */
function toPaise(rupees: unknown): number | null {
  const n = typeof rupees === 'string' && /^\d+(\.\d+)?$/.test(rupees) ? Number(rupees) : rupees;
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 100) : null;
}
