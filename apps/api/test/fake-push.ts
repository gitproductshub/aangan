import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A stand-in for the push company of a browser, and for the browser that opens the envelope. */
export class FakePush {
  /** What each phone got, by the end of its address. */
  readonly got = new Map<string, Record<string, unknown>[]>();
  /** Answer this phone with another status. */
  readonly answers = new Map<string, number>();
  readonly headers: Record<string, unknown>[] = [];
  private readonly phones = new Map<string, { key: ReturnType<typeof createECDH>; auth: Buffer }>();
  private server: Server | undefined;
  private url = '';

  async start(): Promise<void> {
    const server = createServer((req, res) => {
      const parts: Buffer[] = [];
      req.on('data', (c: Buffer) => parts.push(c));
      req.on('end', () => {
        const name = (req.url ?? '').slice(1);
        const phone = this.phones.get(name);
        res.statusCode = this.answers.get(name) ?? (phone ? 201 : 404);
        this.headers.push(req.headers);
        if (phone && res.statusCode === 201) this.got.set(name, [...(this.got.get(name) ?? []), JSON.parse(open(Buffer.concat(parts), phone)) as Record<string, unknown>]);
        res.end();
      });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    this.server = server;
    this.url = `http://localhost:${(server.address() as AddressInfo).port}`;
  }
  stop = () => new Promise<void>((done) => (this.server ? this.server.close(() => done()) : done()));

  /** A browser that said yes: what it gives to the website. */
  phone(name: string) {
    const key = createECDH('prime256v1');
    key.generateKeys();
    const auth = randomBytes(16);
    this.phones.set(name, { key, auth });
    return { endpoint: `${this.url}/${name}`, p256dh: key.getPublicKey('base64url'), auth: auth.toString('base64url') };
  }
  texts = (name: string) => (this.got.get(name) ?? []).map((m) => m.title);
}

function open(sealed: Buffer, { key, auth }: { key: ReturnType<typeof createECDH>; auth: Buffer }): string {
  const mine = sealed.subarray(21, 86);
  const ikm = Buffer.from(hkdfSync('sha256', key.computeSecret(mine), auth, Buffer.concat([Buffer.from('WebPush: info\0'), key.getPublicKey(), mine]), 32));
  const part = (info: string, n: number) => Buffer.from(hkdfSync('sha256', ikm, sealed.subarray(0, 16), info, n));
  const cipher = createDecipheriv('aes-128-gcm', part('Content-Encoding: aes128gcm\0', 16), part('Content-Encoding: nonce\0', 12));
  cipher.setAuthTag(sealed.subarray(-16));
  return Buffer.concat([cipher.update(sealed.subarray(86, -16)), cipher.final()]).toString('utf8').slice(0, -1);
}
