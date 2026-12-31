import { describe, expect, it } from 'vitest';
import { compareVersion } from './app-version';

const own = { version: 'aaa1111', build: 202612171000 };

describe('compareVersion (V5-19)', () => {
  it('same version = nothing to do', () => {
    expect(compareVersion(own, { ...own }, { minBuild: 0, blocked: [] })).toBe('ok');
  });
  it('a newer live version = update', () => {
    expect(compareVersion(own, { version: 'bbb2222', build: 202612171100 }, null)).toBe('update');
  });
  it('an older live version (rollback) is not treated as an update from a newer copy', () => {
    expect(compareVersion(own, { version: 'zzz0000', build: 202612170900 }, null)).toBe('ok');
  });
  it('too old a build = force refresh', () => {
    expect(compareVersion(own, null, { minBuild: 202612171001, blocked: [] })).toBe('force');
  });
  it('the live version is never forced, also when old ones are switched off: no refresh without end (Phase 10.14)', () => {
    expect(compareVersion(own, { ...own }, { minBuild: 202612179999, blocked: ['aaa1111'] })).toBe('ok');
    // The owner went back to an older version: the bad newer one goes too.
    expect(compareVersion(own, { version: 'zzz0000', build: 202612170900 }, { minBuild: 202612171200, blocked: [] })).toBe('force');
  });
  it('a switched-off version = force refresh', () => {
    expect(compareVersion(own, null, { minBuild: 0, blocked: ['aaa1111'] })).toBe('force');
  });
  it('a developer copy never refreshes itself', () => {
    expect(compareVersion({ version: 'dev', build: 0 }, { version: 'x', build: 5 }, { minBuild: 9, blocked: [] })).toBe('ok');
  });
  it('offline / no answer = nothing to do', () => {
    expect(compareVersion(own, null, null)).toBe('ok');
  });
});
