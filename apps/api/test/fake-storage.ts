import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const FAKE_STORAGE_KEY = 'e2e-storage-key';

/** A stand-in for the S3 storage in tests: keeps the files in memory. */
export class FakeStorage {
  readonly buckets = new Set<string>();
  readonly files = new Map<string, { type: string; body: Buffer }>();
  /** Answer everything with this status. */
  broken: number | null = null;
  private server: Server | undefined;

  async start(port = 0): Promise<string> {
    const server = createServer((req, res) => {
      const parts: Buffer[] = [];
      req.on('data', (c: Buffer) => parts.push(c));
      req.on('end', () => {
        const no = (status: number, code: string) => {
          res.statusCode = status;
          res.end(`<?xml version="1.0"?><Error><Code>${code}</Code></Error>`);
        };
        if (this.broken) return no(this.broken, 'InternalError');
        if (!req.headers.authorization?.startsWith(`AWS4-HMAC-SHA256 Credential=${FAKE_STORAGE_KEY}/`) || !req.headers['x-amz-date']) return no(403, 'InvalidAccessKeyId');
        const [, bucket = '', ...rest] = (req.url ?? '').replace(/\?.*$/, '').split('/');
        const key = rest.join('/');
        if (!key && req.method === 'PUT') {
          this.buckets.add(bucket);
          return res.end();
        }
        if (!this.buckets.has(bucket)) return no(404, 'NoSuchBucket');
        if (!key) return res.end('<ListBucketResult/>');
        if (req.method === 'PUT') {
          this.files.set(key, { type: String(req.headers['content-type']), body: Buffer.concat(parts) });
          return res.end();
        }
        const file = this.files.get(key);
        if (req.method === 'DELETE') {
          this.files.delete(key);
          res.statusCode = 204;
          return res.end();
        }
        if (!file) return no(404, 'NoSuchKey');
        res.setHeader('Content-Type', file.type);
        const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
        if (!range) return res.setHeader('Content-Length', file.body.length).end(file.body);
        const to = Math.min(range[2] ? Number(range[2]) : Infinity, file.body.length - 1);
        const part = file.body.subarray(Number(range[1]), to + 1);
        res.statusCode = 206;
        res.setHeader('Content-Range', `bytes ${range[1]}-${to}/${file.body.length}`);
        res.setHeader('Content-Length', part.length).end(part);
      });
    });
    this.server = server;
    await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    this.server?.closeAllConnections();
    await new Promise((resolve) => this.server?.close(resolve));
  }
}
