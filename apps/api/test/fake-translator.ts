import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A stand-in for Google Cloud Translation in tests: puts the language before every text ("hi:One"). */
export class FakeTranslator {
  readonly asked: { target: string; q: string[] }[] = [];
  readonly keys = new Set<string>();
  /** Answer with this status instead of a translation. */
  status = 200;
  private server: Server | undefined;

  async start(): Promise<string> {
    const server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c: Buffer) => (raw += c.toString()));
      req.on('end', () => {
        this.keys.add(String(req.headers['x-goog-api-key']));
        res.statusCode = this.status;
        res.setHeader('Content-Type', 'application/json');
        if (this.status !== 200) return res.end(JSON.stringify({ error: { details: [{ reason: 'API_KEY_INVALID' }] } }));
        if (req.method === 'GET') return res.end(JSON.stringify({ data: { languages: [] } }));
        const { q, target } = JSON.parse(raw) as { q: string[]; target: string };
        this.asked.push({ target, q });
        res.end(JSON.stringify({ data: { translations: q.map((t) => ({ translatedText: `${target}:${t}` })) } }));
      });
    });
    this.server = server;
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v2`;
  }

  async stop(): Promise<void> {
    await new Promise((resolve) => this.server?.close(resolve));
  }
}
