import type { Prisma } from '../generated/prisma/client.js';

/** Has one of the places of the plan: waiting for the check, or up. A draft and a refused one do not. */
export const projectPlaces: Prisma.ProjectWhereInput = { deletedAt: null, status: { in: ['WAITING', 'LIVE'] } };
