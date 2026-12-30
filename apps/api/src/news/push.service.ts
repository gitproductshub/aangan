import { Inject, Injectable } from '@nestjs/common';
import { websiteOrigin } from '../auth/lock-link.js';
import { decryptText, encryptText, keyedHash } from '../common/crypto.js';
import { ProviderBusyError, isBusyStatus, withRetry } from '../common/retry.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { isPushEndpoint, isPushKeys, type PushAddress, type PushKeys, pushKeys, sealPush } from './web-push.js';

const WAIT_MS = 8000;
/** So long the push company keeps it for a phone that is off. */
const KEEP_SECONDS = 24 * 3600;

/** What the phone gets. `link` = the page it opens. */
export interface PushMessage {
  id?: string;
  title: string;
  text: string;
  link: string;
  /** The app icon of the branding (Phase 10.12); without it our own. */
  icon?: string;
}
/** GONE = this browser does not want it any more (the push company says so). */
export type PushResult = 'SENT' | 'GONE' | 'FAILED';

/** The way to a phone: seals a message and hands it to the push company of that browser. */
@Injectable()
export class PushService {
  readonly keys: PushKeys;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.keys = pushKeys(config.hashSecret);
  }

  isAddress(address: PushAddress): boolean {
    return isPushEndpoint(address.endpoint, this.config.environment === 'development') && isPushKeys(address);
  }
  hash(address: PushAddress): string {
    return keyedHash(this.config.hashSecret, 'push-address', address.endpoint);
  }
  seal(address: PushAddress): string {
    return encryptText(this.config.hashSecret, 'push-address', JSON.stringify(address));
  }

  async send(sealed: string, message: PushMessage): Promise<PushResult> {
    const open = decryptText(this.config.hashSecret, 'push-address', sealed);
    if (!open) return 'GONE';
    const address = JSON.parse(open) as PushAddress;
    try {
      const status = await withRetry(
        async () => {
          const answer = await fetch(address.endpoint, {
            method: 'POST',
            headers: {
              Authorization: this.keys.proof(address.endpoint, websiteOrigin(this.config)),
              'Content-Encoding': 'aes128gcm',
              'Content-Type': 'application/octet-stream',
              TTL: String(KEEP_SECONDS),
              Urgency: 'high',
            },
            body: new Uint8Array(sealPush(JSON.stringify(message), address)),
            redirect: 'manual',
            signal: AbortSignal.timeout(WAIT_MS),
          });
          await answer.body?.cancel();
          if (isBusyStatus(answer.status)) throw new ProviderBusyError(answer.status);
          return answer.status;
        },
        { retryable: () => true },
      );
      if (status === 404 || status === 410) return 'GONE';
      return status >= 200 && status < 300 ? 'SENT' : 'FAILED';
    } catch {
      return 'FAILED';
    }
  }
}
