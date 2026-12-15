import { CaptchaUnavailableError } from './captcha.types.js';

/**
 * Both Turnstile and reCAPTCHA check a token with the same kind of call: POST form (secret, response, remoteip)
 * to a "siteverify" address, answer { success: boolean }.
 */
export async function siteVerify(
  url: string,
  fields: Record<string, string | undefined>,
): Promise<boolean> {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) if (v) body.set(k, v);
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', body, signal: AbortSignal.timeout(5_000) });
  } catch {
    throw new CaptchaUnavailableError('captcha provider not reachable');
  }
  if (!res.ok) throw new CaptchaUnavailableError(`captcha provider answered ${res.status}`);
  const data = (await res.json()) as { success?: unknown };
  return data.success === true;
}
