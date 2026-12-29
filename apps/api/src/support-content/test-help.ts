import type { TestPerson } from '../agreements/test-agreements.js';
import type { DatabaseService } from '../database/database.service.js';

const HOUR = 3_600_000;

/** Help of the test world (Phase 9.10): one question with a video that only test accounts see, one hidden, one ready reply, a notice that runs and one that is over. */
export async function fillTestHelp(database: DatabaseService, accounts: TestPerson[]): Promise<void> {
  const writer = accounts.find((a) => a.name === 'Test Content Writer')?.id ?? null;
  await database.run({ kind: 'system', reason: 'test help' }, async (db) => {
    if ((await db.helpArticle.count({ where: { isTest: true } })) === 0) {
      const all = ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'];
      const same = { isTest: true, topic: 'ACCOUNT', roles: all };
      await db.helpArticle.createMany({
        data: [
          { ...same, position: 900, questionEn: 'Test question: how do I change my city?', questionHi: 'टेस्ट सवाल: मैं अपना शहर कैसे बदलूँ?', questionGu: 'ટેસ્ટ સવાલ: હું મારું શહેર કેવી રીતે બદલું?', answerEn: 'Open the menu, then Manage account. Change the city and press Save.', answerHi: 'मेनू खोलें, फिर खाता। शहर बदलें और सेव दबाएँ।', answerGu: 'મેનુ ખોલો, પછી ખાતું. શહેર બદલો અને સેવ દબાવો.' },
          { ...same, position: 910, shown: false, questionEn: 'Test question that is hidden', questionHi: 'टेस्ट सवाल जो छुपा है', questionGu: 'ટેસ્ટ સવાલ જે છુપાયેલો છે', answerEn: 'Nobody sees this answer in the help.', answerHi: 'यह जवाब मदद में किसी को नहीं दिखता।', answerGu: 'આ જવાબ મદદમાં કોઈને દેખાતો નથી.' },
        ],
      });
    }
    if ((await db.readyReply.count({ where: { isTest: true } })) === 0)
      await db.readyReply.create({ data: { isTest: true, category: 'LISTING', position: 900, nameEn: 'Test: send more photos', nameHi: 'टेस्ट: और फोटो भेजें', nameGu: 'ટેસ્ટ: વધુ ફોટા મોકલો', wordsEn: 'Please add clear photos of every room, then send the property again.', wordsHi: 'कृपया हर कमरे की साफ फोटो जोड़ें, फिर प्रॉपर्टी दोबारा भेजें।', wordsGu: 'કૃપા કરીને દરેક રૂમના ચોખ્ખા ફોટા ઉમેરો, પછી પ્રોપર્ટી ફરી મોકલો.' } });
    if ((await db.problemNotice.count({ where: { isTest: true, endsAt: { gt: new Date() } } })) === 0) {
      const at = (hours: number) => new Date(Date.now() + hours * HOUR);
      await db.problemNotice.createMany({
        data: [
          { isTest: true, createdBy: writer, roles: ['BROKER'], createdAt: at(-30), endsAt: at(-28), wordsEn: 'Test: photos took long to load. It works again.', wordsHi: 'टेस्ट: फोटो खुलने में देर लगी। अब ठीक है।', wordsGu: 'ટેસ્ટ: ફોટા ખૂલવામાં વાર લાગી. હવે બરાબર છે.' },
          { isTest: true, createdBy: writer, roles: ['CUSTOMER', 'VENDOR'], createdAt: at(-1), endsAt: at(23), wordsEn: 'Test: payments are slow today. We are working on it.', wordsHi: 'टेस्ट: आज पेमेंट धीमा है। हम ठीक कर रहे हैं।', wordsGu: 'ટેસ્ટ: આજે પેમેન્ટ ધીમું છે. અમે ઠીક કરી રહ્યા છીએ.' },
        ],
      });
    }
  });
}
