import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { en } from '../../../i18n/en';
import { gu } from '../../../i18n/gu';
import { hi } from '../../../i18n/hi';
import { actionText, byDay, detailLines } from './audit-text';
import type { AuditRow } from './control-types';

const row = (more: Partial<AuditRow>): AuditRow => ({ id: '1', at: '2026-12-24T09:00:00.000Z', action: 'member.suspend', by: null, on: null, reason: null, facts: [], ...more });

describe('"Who changed what" in words', () => {
  it('every action the server shows has its words in all three languages', () => {
    const source = readFileSync('../api/src/admin/audit-facts.ts', 'utf8');
    const actions = [...source.matchAll(/^ {2}'([a-z_.]+)': '/gm)].map((m) => m[1] ?? '');
    expect(actions.length).toBeGreaterThan(30);
    for (const m of [en, hi, gu]) expect(actions.filter((a) => actionText(m, a) === a)).toEqual([]);
  });

  it('says what changed, from what to what, and the reason', () => {
    const facts: AuditRow['facts'] = [
      { what: 'state', role: null, from: 'ACTIVE', to: 'SUSPENDED' },
      { what: 'days', role: null, from: null, to: '5' },
      { what: 'twoFactor', role: 'BROKER', from: 'false', to: 'true' },
      { what: 'demoDays', role: 'VENDOR', from: '7', to: '1' },
    ];
    expect(detailLines(en, row({ facts, reason: 'Wrong papers' }), 'en')).toEqual([
      'Status: Active → Suspended',
      'Days: 5 days',
      'Broker · Two-step login: Off → On',
      'Vendor · Demo days: 7 days → 1 day',
      'Reason: Wrong papers',
    ]);
  });

  it('puts the rows under their day', () => {
    const rows = [row({ id: '3', at: '2026-12-24T12:00:00' }), row({ id: '2', at: '2026-12-24T09:00:00' }), row({ id: '1', at: '2026-12-20T09:00:00' })];
    expect(byDay(rows).map((d) => d.rows.map((r) => r.id))).toEqual([['3', '2'], ['1']]);
  });
});
