import { Global, Injectable, Logger, Module } from '@nestjs/common';

/**
 * Live sync (owner rule 17 Dec, CLAUDE.md section 20): the server tells every open screen of a member at once that
 * something changed. The event carries no data, only what to ask again: "session" = check the login (logout, logout
 * everywhere, device lock, account lock / close); "account" = account details changed; "approvals" = the approval queue
 * changed (only Super Admin screens); "listings" = Super Admin decided about a property of the member; "projects" = the same of a project; "enquiries" = somebody asked,
 * or something about a visit changed; "agreements" = something waits for an answer, or an agreement changed; "tickets" = support answered, or a ticket came or changed. The screen then asks the
 * normal API, which checks everything again (no data travels over the live line).
 * Each Part adds its own event names here (badge, leads, listing status, agreement status, ...).
 */
export type LiveEvent = 'session' | 'account' | 'approvals' | 'listings' | 'projects' | 'enquiries' | 'agreements' | 'tickets';
type LiveListener = (event: LiveEvent) => void;

/**
 * Carries events between API copies. One copy now (Render / one Hostinger server): in memory. Several copies later
 * (SCALE-PLAN 5 lakh): a Redis pub/sub bus with the same two functions; nothing else changes.
 */
interface LiveBus {
  publish(userId: string, event: LiveEvent): void;
  subscribe(userId: string, listener: LiveListener): () => void;
}

class MemoryLiveBus implements LiveBus {
  private readonly listeners = new Map<string, Set<LiveListener>>();

  publish(userId: string, event: LiveEvent): void {
    for (const listener of this.listeners.get(userId) ?? []) listener(event);
  }

  subscribe(userId: string, listener: LiveListener): () => void {
    const set = this.listeners.get(userId) ?? new Set<LiveListener>();
    set.add(listener);
    this.listeners.set(userId, set);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(userId);
    };
  }

  /** Open live lines of one member (limit against abuse). */
  count(userId: string): number {
    return this.listeners.get(userId)?.size ?? 0;
  }
}

@Injectable()
export class LiveEvents {
  private readonly logger = new Logger('Live');
  readonly bus = new MemoryLiveBus();

  /** Call AFTER the change is saved (outside the transaction), so the screen that asks again sees it. */
  tell(userId: string, event: LiveEvent): void {
    try {
      this.bus.publish(userId, event);
    } catch {
      // A broken screen connection never breaks the change itself; the 30 s / focus check still finds it.
      this.logger.warn(`live event ${event} could not be delivered`);
    }
  }
}

/** Global, so auth / account (and every later panel) can tell without importing the live line's module. */
@Global()
@Module({ providers: [LiveEvents], exports: [LiveEvents] })
export class LiveEventsModule {}
