import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { pincodeIn } from '@aangan/validation';
import { decryptText } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';

const SYSTEM: DbActor = { kind: 'system', reason: 'pincodes of properties' };
const AT_ONCE = 200;

/** Reads the pincode out of the addresses that were written before the search knew pincodes (Phase 4.2). Once each; later starts find nothing. */
@Injectable()
export class PincodesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PincodesService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  /** The server does not wait for it: the search works meanwhile, only without these pincodes. */
  onApplicationBootstrap(): void {
    void this.fill().catch(() => this.logger.warn('Pincodes could not be read; the next start tries again'));
  }

  async fill(): Promise<number> {
    let done = 0;
    for (;;) {
      const rows = await this.database.run(SYSTEM, async (db) => {
        const open = await db.listing.findMany({ where: { pincode: null, addressEncrypted: { not: null } }, orderBy: { id: 'asc' }, take: AT_ONCE, select: { id: true, addressEncrypted: true } });
        const codes = open.map((l) => this.read(l.addressEncrypted));
        if (open.length > 0) await db.$executeRaw`UPDATE listings l SET pincode = n.code FROM unnest(${open.map((l) => l.id)}::uuid[], ${codes}::text[]) AS n(id, code) WHERE l.id = n.id AND l.pincode IS NULL`;
        return open.length;
      });
      done += rows;
      if (rows < AT_ONCE) return done;
    }
  }

  /** An address that this server cannot open has none. */
  private read(sealed: string | null): string {
    return pincodeIn((sealed && decryptText(this.config.hashSecret, 'listing-address', sealed)) ?? '');
  }
}
