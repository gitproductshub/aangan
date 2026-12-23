import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const FAKE_MARK = { hi: 'हि', gu: 'ગુ' } as const;

/** A stand-in for Google Gemini in tests: puts the language before every text ("हि:One"). */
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
        if (req.method === 'GET') {
          return res.end(JSON.stringify({ models: [{ name: 'models/gemini-9.9-flash', supportedGenerationMethods: ['generateContent'] }] }));
        }
        const body = JSON.parse(raw) as { systemInstruction: { parts: [{ text: string }] }; contents: [{ parts: [{ text: string }] }] };
        const target = body.systemInstruction.parts[0].text.includes('into Hindi') ? 'hi' : 'gu';
        const q = JSON.parse(body.contents[0].parts[0].text) as string[];
        this.asked.push({ target, q });
        // One real letter of the language, like a real answer.
        const text = JSON.stringify(q.map((t) => `${FAKE_MARK[target]}:${t}`));
        res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
      });
    });
    this.server = server;
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1beta`;
  }

  async stop(): Promise<void> {
    await new Promise((resolve) => this.server?.close(resolve));
  }
}
