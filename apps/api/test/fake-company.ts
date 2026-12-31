import { createHmac, randomBytes } from 'node:crypto';

interface Link {
  ref: string;
  key: string;
  paise: number;
  status: 'open' | 'paid' | 'over';
  paid: number;
  transactionId: string;
  order: Record<string, unknown>;
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Razorpay and Cashfree as their own SDKs describe them (payment links), for the tests: no request leaves the machine. */
export class FakeCompany {
  readonly links: Link[] = [];
  readonly asked: string[] = [];
  down = false;
  /** The answer to the next new page gets lost on its way. */
  loseNext = false;

  handles = (url: string) => /^https:\/\/(api\.razorpay|sandbox\.cashfree|api\.cashfree)\.com\//.test(url);

  answer(url: string, init: RequestInit = {}): Response {
    if (this.down) throw new TypeError('fetch failed');
    const { pathname, searchParams, hostname } = new URL(url);
    this.asked.push(`${init.method ?? 'GET'} ${hostname}${pathname}`);
    const razorpay = hostname.includes('razorpay');
    const [, what, ref, more] = (razorpay ? pathname.replace('/v1', '') : pathname.replace('/pg', '')).split('/');
    if (what === 'orders') return json({}, razorpay ? 200 : 404);
    const view: (link: Link) => object = razorpay ? this.asRazorpay : this.asCashfree;
    if (init.method === 'POST' && !ref) {
      const order = JSON.parse(String(init.body)) as Record<string, unknown>;
      const key = String(razorpay ? order.reference_id : order.link_id);
      if (this.links.some((l) => l.key === key)) return json({ error: 'exists' }, razorpay ? 400 : 409);
      const link: Link = { ref: razorpay ? `plink_${randomBytes(7).toString('hex')}` : key, key, paise: razorpay ? Number(order.amount) : Math.round(Number(order.link_amount) * 100), status: 'open', paid: 0, transactionId: '', order };
      this.links.push(link);
      if (this.loseNext) {
        this.loseNext = false;
        return json({}, 502);
      }
      return json(view(link));
    }
    if (!ref) return json({ payment_links: this.links.filter((l) => l.key === searchParams.get('reference_id')).map((l) => view(l)) });
    const link = this.links.find((l) => l.ref === ref);
    if (!link) return json({ error: 'not found' }, 404);
    if (more === 'cancel') {
      if (link.status === 'paid') return json({ error: 'paid' }, 400);
      link.status = 'over';
    }
    if (more === 'orders') return json(link.status === 'paid' ? [{ order_id: link.transactionId, order_status: 'PAID' }] : []);
    return json(view(link));
  }
  private asRazorpay = (l: Link) => ({ id: l.ref, reference_id: l.key, amount: l.paise, amount_paid: l.paid, currency: 'INR', status: { open: 'created', paid: 'paid', over: 'cancelled' }[l.status], short_url: `https://rzp.io/i/${l.ref.slice(6)}`, payments: l.status === 'paid' ? [{ payment_id: l.transactionId, status: 'captured', amount: l.paid }] : null });
  private asCashfree = (l: Link) => ({ link_id: l.key, link_amount: l.paise / 100, link_amount_paid: l.paid / 100, link_currency: 'INR', link_status: { open: 'ACTIVE', paid: 'PAID', over: 'EXPIRED' }[l.status], link_url: `https://payments.cashfree.com/links/${l.key.slice(0, 8)}` });

  /** Somebody pays on the page. */
  pay(link: Link, paise = link.paise): void {
    link.status = 'paid';
    link.paid = paise;
    link.transactionId = `pay_${randomBytes(7).toString('hex')}`;
  }
}

/** A message as the company sends it: the body and the headers of its signature. */
export function razorpayMessage(secret: string, ref: string, more: object = {}): { body: string; headers: Record<string, string> } {
  const body = JSON.stringify({ entity: 'event', event: 'payment_link.paid', contains: ['payment_link', 'order', 'payment'], payload: { payment_link: { entity: { id: ref, status: 'paid' } } }, ...more });
  return { body, headers: { 'X-Razorpay-Signature': createHmac('sha256', secret).update(body).digest('hex') } };
}
export function cashfreeMessage(secret: string, ref: string, at = Date.now()): { body: string; headers: Record<string, string> } {
  const body = JSON.stringify({ data: { cf_link_id: 1_576_977, link_id: ref, link_status: 'PAID', order: { transaction_status: 'SUCCESS' } }, type: 'PAYMENT_LINK_EVENT', version: 1 });
  return { body, headers: { 'x-webhook-timestamp': String(at), 'x-webhook-signature': createHmac('sha256', secret).update(`${at}${body}`).digest('base64') } };
}
