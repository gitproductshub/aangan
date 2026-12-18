import { afterEach, describe, expect, it, vi } from 'vitest';
import { openLiveLine } from './live';

class FakeLine {
  static CLOSED = 2;
  static last: FakeLine | null = null;
  readyState = 0;
  closed = false;
  private readonly handlers = new Map<string, (() => void)[]>();
  constructor(readonly url: string) {
    FakeLine.last = this;
  }
  addEventListener(name: string, fn: () => void) {
    this.handlers.set(name, [...(this.handlers.get(name) ?? []), fn]);
  }
  fire(name: string) {
    for (const fn of this.handlers.get(name) ?? []) fn();
  }
  close() {
    this.closed = true;
  }
}

describe('live line (CLAUDE.md section 20)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('working only after "ready"; events reach the screen; closing closes the line', () => {
    vi.stubGlobal('EventSource', FakeLine);
    const events: string[] = [];
    const working: boolean[] = [];
    const close = openLiveLine((e) => events.push(e), (w) => working.push(w));
    const line = FakeLine.last as FakeLine;
    expect(line.url).toBe('/api/v1/live');
    expect(working).toEqual([]);
    line.fire('ready');
    line.fire('session');
    line.fire('account');
    expect(working).toEqual([true]);
    expect(events).toEqual(['session', 'account']);
    close();
    expect(line.closed).toBe(true);
  });

  it('a dropped line = not working (30-second check again); closed for good = check the login now', () => {
    vi.stubGlobal('EventSource', FakeLine);
    const events: string[] = [];
    const working: boolean[] = [];
    openLiveLine((e) => events.push(e), (w) => working.push(w));
    const line = FakeLine.last as FakeLine;
    line.fire('error');
    expect(working).toEqual([false]);
    expect(events).toEqual([]);
    line.readyState = FakeLine.CLOSED;
    line.fire('error');
    expect(events).toEqual(['session']);
  });
});
