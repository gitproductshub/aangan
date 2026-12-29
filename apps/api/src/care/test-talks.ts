import type { TalkResult } from '@aangan/validation';
import type { TestPerson } from '../agreements/test-agreements.js';
import { DAY_MS } from '../admin/members.service.js';
import { encryptText, timeId } from '../common/crypto.js';
import type { DatabaseService } from '../database/database.service.js';
import { PURPOSE } from './care.service.js';

interface TestTalk {
  about: string;
  by: 'Test Support Agent 1' | 'Test Support Agent 2' | 'Test Team Lead';
  kind: 'NOTE' | 'CALL' | 'WHATSAPP';
  result?: TalkResult;
  words?: string;
  /** So many days ago. */
  ago: number;
  /** Call again so many days from now. */
  again?: number;
}
/** A note, and a call with every result (P7; Phase 9.5). */
const TALKS: TestTalk[] = [
  { about: 'Test Customer 2', by: 'Test Support Agent 1', kind: 'NOTE', words: 'Speaks Gujarati. Best reached after 5 PM.', ago: 3 },
  { about: 'Test Customer 2', by: 'Test Support Agent 1', kind: 'CALL', result: 'TALKED', words: 'Showed him where the photos go. He tries it again in the evening.', ago: 2 },
  { about: 'Test Customer 2', by: 'Test Support Agent 2', kind: 'CALL', result: 'LATER', ago: 1, again: 1 },
  { about: 'Test Builder 1', by: 'Test Team Lead', kind: 'WHATSAPP', result: 'INTERESTED', words: 'Wants to see how his team can use the app.', ago: 1, again: 3 },
  { about: 'Test Vendor 1', by: 'Test Support Agent 2', kind: 'CALL', result: 'NO', words: 'Has enough work now.', ago: 6 },
];

/** Notes and calls about the test accounts; what is there already stays as it is. */
export async function fillTestTalks(database: DatabaseService, secret: string, people: TestPerson[]): Promise<void> {
  const idOf = (name: string) => people.find((p) => p.name === name)?.id;
  await database.run({ kind: 'system', reason: 'test talks' }, async (db) => {
    if ((await db.memberTalk.count({ where: { isTest: true } })) > 0) return;
    for (const t of TALKS) {
      const [userId, byId] = [idOf(t.about), idOf(t.by)];
      if (!userId || !byId) continue;
      const at = new Date(Date.now() - t.ago * DAY_MS);
      await db.memberTalk.create({ data: { id: timeId(at.getTime()), userId, byId, kind: t.kind, result: t.result, wordsEncrypted: t.words ? encryptText(secret, PURPOSE, t.words) : null, againOn: t.again ? new Date(Date.now() + t.again * DAY_MS) : null, createdAt: at } });
    }
  });
}
