import { Injectable } from '@nestjs/common';
import { LIMITS } from '@aangan/validation';
import { DatabaseService } from '../database/database.service.js';
import type { AuthMember } from './auth.service.js';

/** "Known problem" for his role, in the three languages: the screen shows the one it needs (P7; Phase 9.10). */
export interface RunningNotice {
  id: string;
  words: { en: string; hi: string; gu: string };
}

/** It travels with the look at the login, which every open screen asks every 30 seconds: no call of its own. The database gives only what is for him. */
@Injectable()
export class NoticesService {
  constructor(private readonly database: DatabaseService) {}

  async of(member: AuthMember): Promise<RunningNotice[]> {
    if (member.role === 'STAFF' || member.role === 'SUPER_ADMIN') return [];
    const rows = await this.database.run({ kind: 'member', userId: member.userId, role: member.role }, (db) =>
      db.problemNotice.findMany({ where: { endsAt: { gt: new Date() }, roles: { has: member.role } }, orderBy: { id: 'desc' }, take: LIMITS.notices, select: { id: true, wordsEn: true, wordsHi: true, wordsGu: true } }),
    );
    return rows.map((n) => ({ id: n.id, words: { en: n.wordsEn, hi: n.wordsHi, gu: n.wordsGu } }));
  }
}
