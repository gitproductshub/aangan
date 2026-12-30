import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { currentRequest } from '../common/request-context.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { type AccountRole, Prisma, PrismaClient } from '../generated/prisma/client.js';
import { buildPoolConfig } from './pool-config.js';

export type Db = Prisma.TransactionClient;

/** Who is acting. Row-level security in the database uses this (see the security_rls migration). */
export type DbActor =
  /** `tests`: Super Admin asks for the rows of the test accounts too ("Switch panel"); without it nobody ever sees them. */
  /** `market`: this request looks for a property, so it also reads the open ones of other owners (Phase 3.6). */
  | { kind: 'member'; userId: string; role: AccountRole; tests?: boolean; market?: boolean }
  /** Somebody on the website without a login (Part 4): reads only open properties of real members, writes nothing. */
  | { kind: 'visitor' }
  /** Trusted server flows before a member is known (login lookup, background jobs). Give a reason. */
  | { kind: 'system'; reason: string };

/**
 * First word of a big question that is asked again and again with the same words (a dashboard): every connection keeps its plan. With row-level security
 * planning such a question takes longer than answering it. PgBouncer (Part 12) needs `max_prepared_statements` for it.
 */
export const KEEP_PLAN = Prisma.raw('/* keep plan */');
const planName = ({ sql }: { sql: string }) => (sql.trimStart().startsWith(KEEP_PLAN.sql) ? `keep_${createHash('sha256').update(sql).digest('hex').slice(0, 24)}` : '');

const PING_WAIT_MS = 5000;
/** How long a request waits for a free connection when many come at once. Prisma's own 2 seconds made errors out of a short queue (load test, 26/12/2026). */
const FREE_LINE_WAIT_MS = 10_000;

/** Error name + code + the first line of the message, with any address / user / password removed. */
function describe(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  const code = (error as { code?: unknown }).code;
  const line = error.message.split('\n').find((l) => l.trim() !== '') ?? '';
  const clean = line.replace(/\b\w+:\/\/\S+/g, '<url>').replace(/@[\w.-]+/g, '@<host>').slice(0, 160);
  return `${error.name}${typeof code === 'string' ? ` ${code}` : ''}: ${clean}`;
}

/**
 * The only way the app reaches the database. Every call runs in a transaction as the restricted role
 * `aangan_app` with the actor set, so the database itself blocks access to other members' rows (no IDOR).
 */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly client: PrismaClient;
  private readonly logger = new Logger(DatabaseService.name);

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    const adapter = new PrismaPg(
      buildPoolConfig(config.database.url, config.database.ssl, config.database.poolMax),
      { statementNameGenerator: planName },
    );
    this.client = new PrismaClient({ adapter });
  }

  run<T>(actor: DbActor, work: (db: Db) => Promise<T>): Promise<T> {
    const userId = actor.kind === 'member' ? actor.userId : '';
    const role = actor.kind === 'member' ? actor.role : '';
    const system = actor.kind === 'system' ? 'on' : '';
    const tests = actor.kind === 'member' && actor.tests ? 'on' : '';
    const market = actor.kind === 'member' && actor.market ? 'on' : '';
    const visitor = actor.kind === 'visitor' ? 'on' : '';
    // "View as user" (Phase 9.6): whatever the request asks, nothing is written and the private tables stay shut.
    const looking = currentRequest()?.looking;
    return this.client.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('role', 'aangan_app', true),
        set_config('app.user_id', ${userId}, true),
        set_config('app.role', ${role}, true),
        set_config('app.system', ${system}, true),
        set_config('app.tests', ${tests}, true),
        set_config('app.market', ${market}, true),
        set_config('app.visitor', ${visitor}, true)`;
      if (looking) await tx.$executeRaw`SELECT set_config('app.looking', 'on', true), set_config('app.look', ${looking}, true), set_config('transaction_read_only', 'on', true)`;
      return work(tx);
    }, { maxWait: FREE_LINE_WAIT_MS });
  }

  /**
   * Readiness check: can we reach the database AND work as aangan_app (the role every request uses)?
   * A plain "SELECT 1" passed on staging while every real request failed (15 Dec), so check the real path.
   */
  async ping(tries = 1): Promise<boolean> {
    // At start a few tries (`tries`): right after a deploy the database pooler may still hold the old server's connections (17 Dec: the
    // new version stopped at start for this). Every failed try says why in the log (no address, user or password).
    for (let attempt = 1; attempt <= tries; attempt++) {
      try {
        await this.run({ kind: 'system', reason: 'readiness check' }, (db) => db.$queryRaw`SELECT 1`);
        return true;
      } catch (error) {
        this.logger.warn(`Database check ${attempt}/${tries} failed: ${describe(error)}`);
        if (attempt < tries) await new Promise((resolve) => setTimeout(resolve, PING_WAIT_MS));
      }
    }
    return false;
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
