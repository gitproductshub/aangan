import type { ServerResponse } from 'node:http';
import { Inject, Injectable } from '@nestjs/common';
import { cookieNames, readCookie } from '../auth/cookies.js';
import { SessionGuard } from '../auth/session.guard.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import type { DbActor } from '../database/database.service.js';
import { marketOf } from '../listings/properties.service.js';

export interface SiteRequest {
  headers: Record<string, string | string[] | undefined>;
}

/**
 * Who looks at the public website. Everybody is the same visitor, also a member who is logged in: the answer never depends on him. Only a
 * browser in which Super Admin has a test account of "Switch panel" open sees the test properties instead (rule 8 of Part 4).
 */
@Injectable()
export class SiteWho {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly session: SessionGuard,
  ) {}

  async of(req: SiteRequest, res: ServerResponse): Promise<DbActor> {
    const cookies = typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
    if (!readCookie(cookies, cookieNames(this.config).test)) return { kind: 'visitor' };
    const look = await this.session.resolve(req, { append: (name, value) => void res.appendHeader(name, value) }, false);
    return look && !look.locked && look.member.test ? marketOf(look.member) : { kind: 'visitor' };
  }
}
