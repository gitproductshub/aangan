import { isIP } from 'node:net';

interface Asked {
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
}

/** The internet address of the visitor. Behind Cloudflare (live) it is CF-Connecting-IP; otherwise the one Express found (trust proxy). */
export function clientIp(req: Asked, trustCloudflare: boolean): string {
  const cf = req.headers['cf-connecting-ip'];
  return trustCloudflare && typeof cf === 'string' && isIP(cf) ? cf : (req.ip ?? '');
}

/** What is blocked for one address: the IPv4 address itself, or the /64 of an IPv6 one (a phone or a house changes the rest by itself). null = no address. */
export function netOf(text: string): string | null {
  const ip = text.trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, '').replace(/\/64$/, '');
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) !== 6 || ip.includes('.') || ip.includes('%')) return null;
  const [head = '', tail] = ip.split('::');
  const front = head ? head.split(':') : [];
  const back = tail ? tail.split(':') : [];
  const all = tail === undefined ? front : [...front, ...Array<string>(8 - front.length - back.length).fill('0'), ...back];
  return `${all.slice(0, 4).map((part) => parseInt(part, 16).toString(16)).join(':')}::/64`;
}
