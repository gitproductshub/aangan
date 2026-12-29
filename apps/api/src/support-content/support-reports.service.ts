import { Injectable } from '@nestjs/common';
import type { ReportDays } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { DatabaseService } from '../database/database.service.js';

/** What one person of the team did in that time; `open` = what lies with him now. */
interface PersonReport {
  id: string;
  name: string;
  solved: number;
  /** First answers, and their average time in minutes (nights too). */
  answers: number;
  minutes: number | null;
  late: number;
  rated: number;
  stars: number | null;
  /** Complaints decided. */
  decided: number;
  open: number;
}
interface TimeReport {
  /** YYYY-MM-DD: the day, or the Monday of the week. */
  day: string;
  came: number;
  solved: number;
  answers: number;
  minutes: number | null;
  late: number;
  rated: number;
  stars: number | null;
  complaints: number;
  decided: number;
}
interface ProblemReport {
  what: 'KIND' | 'PAGE' | 'ERROR';
  name: string;
  n: number;
  /** As many in the same time before. */
  before: number;
}
export interface SupportReport {
  /** The whole team, or only his own work. */
  all: boolean;
  me: PersonReport | null;
  people: PersonReport[];
  problems: ProblemReport[];
  /** Newest first: every day, or every week of the long one. */
  times: TimeReport[];
}

const DAY = 24 * 3_600_000;
const INDIA = 5.5 * 3_600_000;
const isoDay = (at: number) => new Date(at).toISOString().slice(0, 10);

/** The first moment of the report: midnight in India; the long one starts on a Monday and goes week by week. */
export function reportStart(days: ReportDays, now = Date.now()): { since: Date; step: 'DAY' | 'WEEK'; days: string[] } {
  const today = Math.floor((now + INDIA) / DAY) * DAY;
  if (days !== 90) return { since: new Date(today - (days - 1) * DAY - INDIA), step: 'DAY', days: Array.from({ length: days }, (_, i) => isoDay(today - i * DAY)) };
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
  return { since: new Date(monday - 12 * 7 * DAY - INDIA), step: 'WEEK', days: Array.from({ length: 13 }, (_, i) => isoDay(monday - i * 7 * DAY)) };
}

/** Staff > "Reports" (P7 "Quality aur reports"; Phase 9.10): only counts. The database decides whether he gets the team or only himself. */
@Injectable()
export class SupportReportsService {
  constructor(private readonly database: DatabaseService) {}

  read(by: AuthMember, days: ReportDays): Promise<SupportReport> {
    const { since, step, days: all } = reportStart(days);
    return this.database.run(actorOf(by), async (db) => {
      const people = await db.$queryRaw<PersonReport[]>`SELECT * FROM app_report_people(${since})`;
      const team = by.role === 'SUPER_ADMIN' || by.rights.includes('reports.view') || by.rights.includes('tickets.lead');
      const worker = by.rights.includes('tickets.work') || by.rights.includes('complaints.work');
      const me = worker ? (people.find((p) => p.id === by.userId) ?? null) : null;
      if (!team) return { all: false, me, people: [], problems: [], times: [] };
      const problems = await db.$queryRaw<ProblemReport[]>`SELECT * FROM app_report_problems(${since})`;
      const times = await db.$queryRaw<TimeReport[]>`SELECT to_char(day, 'YYYY-MM-DD') AS day, came, solved, answers, minutes, late, rated, stars, complaints, decided FROM app_report_times(${step}, ${since})`;
      const none = { came: 0, solved: 0, answers: 0, minutes: null, late: 0, rated: 0, stars: null, complaints: 0, decided: 0 };
      return { all: true, me, people: people.filter((p) => p.id !== by.userId || worker), problems, times: all.map((day) => times.find((t) => t.day === day) ?? { day, ...none }) };
    });
  }
}
