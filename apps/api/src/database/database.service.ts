import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { type AccountRole, PrismaClient, type Prisma } from '../generated/prisma/client.js';
import { buildPoolConfig } from './pool-config.js';

export type Db = Prisma.TransactionClient;

/** Who is acting. Row-level security in the database uses this (see the security_rls migration). */
export type DbActor =
  | { kind: 'member'; userId: string; role: AccountRole }
  /** Trusted server flows before a member is known (login lookup, background jobs). Give a reason. */
  | { kind: 'system'; reason: string };

/**
 * The only way the app reaches the database. Every call runs in a transaction as the restricted role
 * `aangan_app` with the actor set, so the database itself blocks access to other members' rows (no IDOR).
 */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly client: PrismaClient;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    const adapter = new PrismaPg(
      buildPoolConfig(config.database.url, config.database.ssl, config.database.poolMax),
    );
    this.client = new PrismaClient({ adapter });
  }

  run<T>(actor: DbActor, work: (db: Db) => Promise<T>): Promise<T> {
    const userId = actor.kind === 'member' ? actor.userId : '';
    const role = actor.kind === 'member' ? actor.role : '';
    const system = actor.kind === 'system' ? 'on' : '';
    return this.client.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('role', 'aangan_app', true),
        set_config('app.user_id', ${userId}, true),
        set_config('app.role', ${role}, true),
        set_config('app.system', ${system}, true)`;
      return work(tx);
    });
  }

  /**
   * Readiness check: can we reach the database AND work as aangan_app (the role every request uses)?
   * A plain "SELECT 1" passed on staging while every real request failed (15 Dec), so check the real path.
   */
  async ping(): Promise<boolean> {
    try {
      await this.run({ kind: 'system', reason: 'readiness check' }, (db) => db.$queryRaw`SELECT 1`);
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
