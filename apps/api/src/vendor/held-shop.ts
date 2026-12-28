import type { AuthMember } from '../auth/auth.service.js';
import type { Db } from '../database/database.service.js';

/** The own shop, held until the end, so two things at once cannot both take the last place. It begins with the first thing he adds, also before its name is written. */
export async function heldShop(db: Db, member: AuthMember): Promise<string> {
  const { id } = await db.vendorShop.upsert({ where: { userId: member.userId }, create: { userId: member.userId }, update: {}, select: { id: true } });
  await db.$executeRaw`SELECT 1 FROM vendor_shops WHERE id = ${id}::uuid FOR UPDATE`;
  return id;
}
