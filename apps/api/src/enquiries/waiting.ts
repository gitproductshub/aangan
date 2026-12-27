import type { AuthMember } from '../auth/auth.service.js';
import type { Db } from '../database/database.service.js';

/** What waits for this member: new enquiries and visits to answer. */
export interface EnquiryNumbers {
  in: number;
  out: number;
}
/** Those that came to this member about a property. The ones about a project are the customers of a company (projects/leads.service.ts). */
export const toMe = (member: AuthMember) => ({ toId: member.userId, projectId: null });

export async function waitingOf(db: Db, member: AuthMember): Promise<EnquiryNumbers> {
  const asked = (by: 'FROM' | 'TO') => ({ visitState: 'ASKED', visitBy: by, visitAt: { gt: new Date() } });
  return {
    in: await db.enquiry.count({ where: { ...toMe(member), OR: [{ status: 'NEW', openedAt: null }, asked('FROM')] } }),
    out: await db.enquiry.count({ where: { fromId: member.userId, ...asked('TO') } }),
  };
}
