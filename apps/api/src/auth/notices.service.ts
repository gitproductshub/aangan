import { Injectable } from '@nestjs/common';
import { LIMITS, renamed } from '@aangan/validation';
import { BrandService } from '../brand/brand.service.js';
import { DatabaseService } from '../database/database.service.js';
import { EMERGENCIES, type EmergencyName, GateService } from '../watch/gate.service.js';
import type { AuthMember } from './auth.service.js';

/** "Known problem" for his role, in the three languages: the screen shows the one it needs (P7; Phase 9.10). */
export interface RunningNotice {
  id: string;
  words: { en: string; hi: string; gu: string };
}

/** What Super Admin stopped, for his own strip: an emergency switch must not be forgotten (Phase 10.6). */
const STOPPED: Record<EmergencyName, RunningNotice['words']> = {
  maintenance: { en: 'Aangan is closed', hi: 'आंगन बंद है', gu: 'આંગણ બંધ છે' },
  readOnly: { en: 'only looking', hi: 'सिर्फ़ देखना', gu: 'ફક્ત જોવું' },
  signup: { en: 'no new accounts', hi: 'नए खाते बंद', gu: 'નવા એકાઉન્ટ બંધ' },
  listing: { en: 'no new properties', hi: 'नई प्रॉपर्टी बंद', gu: 'નવી પ્રોપર્ટી બંધ' },
  oldApps: { en: 'old versions of the app are switched off', hi: 'ऐप के पुराने वर्ज़न बंद हैं', gu: 'એપના જૂના વર્ઝન બંધ છે' },
  google: { en: 'Google login off', hi: 'Google लॉगिन बंद', gu: 'Google લોગિન બંધ' },
};
const LOOK_ONLY: RunningNotice['words'] = {
  en: 'We are working on Aangan. You can look at everything; changes and new entries work again soon.',
  hi: 'आंगन पर काम चल रहा है। आप सब देख सकते हैं; बदलना और नया जोड़ना थोड़ी देर में फिर चलेगा।',
  gu: 'આંગણ પર કામ ચાલુ છે. તમે બધું જોઈ શકો છો; ફેરફાર અને નવું ઉમેરવું થોડી વારમાં ફરી ચાલશે.',
};
const line = (locale: 'en' | 'hi' | 'gu', start: string, on: EmergencyName[]) => `${start} ${on.map((name) => STOPPED[name][locale]).join(', ')}`;

/** It travels with the look at the login, which every open screen asks every 30 seconds: no call of its own. The database gives only what is for him. */
@Injectable()
export class NoticesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly gate: GateService,
    private readonly brand: BrandService,
  ) {}

  async of(member: AuthMember): Promise<RunningNotice[]> {
    const stopped = this.gate.stopped();
    const on = EMERGENCIES.filter((name) => stopped[name]);
    // Asked every 30 seconds by every open screen: nothing stopped, nothing to look up.
    const name = on.length ? (await this.brand.current()).brand.name : null;
    if (member.role === 'SUPER_ADMIN') return on.length === 0 ? [] : [{ id: `stopped ${on.map((name) => stopped[name]).join(' ')}`, words: renamed({ en: line('en', 'Emergency switch:', on), hi: line('hi', 'इमरजेंसी स्विच:', on), gu: line('gu', 'ઇમરજન્સી સ્વિચ:', on) }, name) }];
    const looking = stopped.readOnly ? [{ id: `looking ${stopped.readOnly}`, words: renamed(LOOK_ONLY, name) }] : [];
    if (member.role === 'STAFF') return looking;
    const rows = await this.database.run({ kind: 'member', userId: member.userId, role: member.role }, (db) =>
      db.problemNotice.findMany({ where: { endsAt: { gt: new Date() }, roles: { has: member.role } }, orderBy: { id: 'desc' }, take: LIMITS.notices, select: { id: true, wordsEn: true, wordsHi: true, wordsGu: true } }),
    );
    return [...looking, ...rows.map((n) => ({ id: n.id, words: { en: n.wordsEn, hi: n.wordsHi, gu: n.wordsGu } }))];
  }
}
