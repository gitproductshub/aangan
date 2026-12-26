import { HttpStatus } from '@nestjs/common';
import type { Db } from '../database/database.service.js';
import { refuse } from '../listings/listing-refusal.js';

type CompanyRole = 'OWNER' | 'MANAGER' | 'SALES';
export interface InCompany {
  id: string;
  role: CompanyRole;
}

/** The company of the one who asks and what he is in it: the same answer that the rules of the database use. null = he has none yet. */
export async function companyOf(db: Db): Promise<InCompany | null> {
  const [row] = await db.$queryRaw<{ id: string | null; role: CompanyRole | null }[]>`SELECT app_company_id() AS id, app_company_role() AS role`;
  return row?.id && row.role ? { id: row.id, role: row.role } : null;
}

/** Projects are written by the owner and a manager (P2 Team). */
export async function projectCompany(db: Db): Promise<InCompany> {
  const own = await companyOf(db);
  if (!own) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
  if (own.role === 'SALES') throw refuse('COMPANY_ROLE', HttpStatus.FORBIDDEN);
  return own;
}

/** Everybody who works with the projects of this company: their open screens are told when something changed. */
export async function companyPeople(db: Db, companyId: string): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`SELECT id FROM app_company_people(${companyId}::uuid, false) AS id`;
  return rows.map((r) => r.id);
}
