import { type ApiResult, isRefusal, newKey, SOFT } from './api';

/** Nothing moved for so long: the line is dead. A slow phone that still sends is never stopped. */
const QUIET_MS = 45_000;

/**
 * Sends one file to our API and tells how far it is (0 to 1). When the line breaks it is sent once more with the same key, so the
 * file is never there twice.
 */
export async function upload<T>(path: string, file: Blob, progress: (done: number) => void): Promise<ApiResult<T>> {
  const key = newKey();
  const first = await send<T>(path, file, key, progress);
  if (first.ok || first.status !== 0) return first;
  await new Promise((resolve) => setTimeout(resolve, 1500));
  return send(path, file, key, progress);
}

function send<T>(path: string, file: Blob, key: string, progress: (done: number) => void): Promise<ApiResult<T>> {
  return new Promise((resolve) => {
    // fetch() cannot say how much of a file went out.
    const req = new XMLHttpRequest();
    let quiet: ReturnType<typeof setTimeout>;
    const alive = (ms = QUIET_MS) => {
      clearTimeout(quiet);
      quiet = setTimeout(() => req.abort(), ms);
    };
    const end = (result: ApiResult<T>) => {
      clearTimeout(quiet);
      resolve(result);
    };
    req.open('POST', `/api/v1${path}`);
    for (const [name, value] of Object.entries({ ...SOFT, 'Content-Type': 'application/octet-stream', 'Idempotency-Key': key })) req.setRequestHeader(name, value);
    req.upload.onprogress = (e) => {
      alive();
      if (e.lengthComputable) progress(e.loaded / e.total);
    };
    // All of it is there; now our server makes it small and stores it.
    req.upload.onload = () => alive(120_000);
    req.onload = () => {
      let data: unknown = {};
      try {
        data = JSON.parse(req.responseText);
      } catch {
        // Not from our API (a proxy in between).
      }
      const ok = req.status >= 200 && req.status < 300;
      if (ok && isRefusal(data)) return end({ ok: false, status: data.statusCode, error: data });
      end(ok ? { ok: true, data: data as T } : { ok: false, status: req.status, error: data as { code?: string } });
    };
    req.onerror = req.onabort = () => end({ ok: false, status: 0, error: { code: 'NETWORK' } });
    alive();
    req.send(file);
  });
}
