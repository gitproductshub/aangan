import { createHash, createHmac } from 'node:crypto';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { Readable } from 'node:stream';
import type { KeyCheck } from '../common/key-check.js';
import type { StorageConfig } from '../config.js';
import type { FileStorage, StoredFile } from './storage.types.js';

const EMPTY = createHash('sha256').update('').digest('hex');
const hmac = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest();

/** AWS Signature Version 4 for one S3 request: the headers to send. The secret key itself never travels. */
export function signS3(
  config: Pick<StorageConfig, 'region' | 'accessKeyId' | 'secretAccessKey'>,
  { method, url, headers = {}, hash = EMPTY, at = new Date() }: { method: string; url: URL; headers?: Record<string, string>; hash?: string; at?: Date },
): Record<string, string> {
  const time = at.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = time.slice(0, 8);
  const signed: Record<string, string> = { ...headers, host: url.host, 'x-amz-content-sha256': hash, 'x-amz-date': time };
  const names = Object.keys(signed).sort();
  const query = [...url.searchParams].map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).sort().join('&');
  const canonical = [method, url.pathname, query, ...names.map((n) => `${n}:${signed[n]}`), '', names.join(';'), hash].join('\n');
  const scope = `${day}/${config.region}/s3/aws4_request`;
  const text = ['AWS4-HMAC-SHA256', time, scope, createHash('sha256').update(canonical).digest('hex')].join('\n');
  const key = ['s3', 'aws4_request'].reduce<Buffer>((k, part) => hmac(k, part), hmac(hmac(`AWS4${config.secretAccessKey}`, day), config.region));
  return {
    ...signed,
    authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${hmac(key, text).toString('hex')}`,
  };
}

interface Ask {
  method: 'GET' | 'PUT' | 'DELETE';
  path?: string;
  headers?: Record<string, string>;
  body?: Buffer | (() => Readable);
  /** Nothing moved on the line for so long: given up. */
  quietMs?: number;
}

/**
 * Any storage that speaks S3 (CLAUDE.md section 15 point 3): the files box on our server now, another one later with other settings only.
 * One private bucket, made by itself the first time.
 */
export class S3Storage implements FileStorage {
  private bucket: Promise<KeyCheck> | undefined;

  constructor(private readonly config: StorageConfig) {}

  /** The keys work and the bucket is there (made when it was missing). */
  checkKeys(): Promise<KeyCheck> {
    this.bucket = this.findBucket();
    return this.bucket;
  }

  async put(key: string, body: Buffer | (() => Readable), { type, bytes }: { type: string; bytes: number }): Promise<void> {
    // It did not work the last time (at the start of the server, for example): asked again, it may be back by now.
    if ((await (this.bucket ?? this.checkKeys())) !== 'ok') await this.checkKeys();
    const headers = { 'content-type': type, 'content-length': String(bytes) };
    const send = async () => {
      const res = await this.ask({ method: 'PUT', path: `/${key}`, headers, body, quietMs: 60_000 });
      const said = await text(res);
      if (res.statusCode !== 200) throw new Error(`storage answered ${res.statusCode} ${codeOf(said)}`);
    };
    // The same file to the same place: once more does no harm.
    await send().catch(send);
  }

  async get(key: string, range?: string): Promise<StoredFile | null> {
    const res = await this.ask({ method: 'GET', path: `/${key}`, headers: range ? { range } : {} });
    const status = res.statusCode ?? 0;
    if (status === 200 || status === 206) return { status, type: res.headers['content-type'] ?? '', bytes: Number(res.headers['content-length']), range: res.headers['content-range'], body: res };
    const said = await text(res);
    if (status === 404 || codeOf(said) === 'NoSuchKey') return null;
    throw new Error(`storage answered ${status} ${codeOf(said)}`);
  }

  async remove(key: string): Promise<void> {
    const res = await this.ask({ method: 'DELETE', path: `/${key}` });
    const said = await text(res);
    if (![200, 204, 404].includes(res.statusCode ?? 0)) throw new Error(`storage answered ${res.statusCode} ${codeOf(said)}`);
  }

  private async findBucket(): Promise<KeyCheck> {
    try {
      const res = await this.ask({ method: 'GET', path: '?list-type=2&max-keys=1' });
      const code = codeOf(await text(res));
      if (res.statusCode === 200) return 'ok';
      if (res.statusCode !== 404 && code !== 'NoSuchBucket') return (res.statusCode ?? 500) >= 500 ? 'unreachable' : 'wrong-keys';
      const made = await this.ask({ method: 'PUT' });
      await text(made);
      return made.statusCode === 200 || made.statusCode === 409 ? 'ok' : 'wrong-keys';
    } catch {
      return 'unreachable';
    }
  }

  private ask({ method, path = '', headers = {}, body, quietMs = 15_000 }: Ask): Promise<IncomingMessage> {
    const url = new URL(`${this.config.endpoint}/${this.config.bucket}${path}`);
    const hash = body === undefined ? EMPTY : Buffer.isBuffer(body) ? createHash('sha256').update(body).digest('hex') : 'UNSIGNED-PAYLOAD';
    const request = url.protocol === 'http:' ? httpRequest : httpsRequest;
    return new Promise((resolve, reject) => {
      const req = request(url, { method, headers: signS3(this.config, { method, url, headers, hash }) }, resolve);
      req.setTimeout(quietMs, () => req.destroy(new Error('storage does not answer')));
      req.on('error', reject);
      if (typeof body !== 'function') return req.end(body);
      const stream = body();
      stream.on('error', (error) => req.destroy(error));
      stream.pipe(req);
    });
  }
}

/** A short answer (errors are a few lines of XML). */
async function text(res: IncomingMessage): Promise<string> {
  let out = '';
  for await (const part of res) if (out.length < 4096) out += String(part);
  return out;
}
const codeOf = (xml: string): string => /<Code>(\w+)<\/Code>/.exec(xml)?.[1] ?? '';
