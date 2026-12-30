import { Inject, Injectable, Logger } from '@nestjs/common';
import { alertSuperAdmin } from '../monitoring/alerts.js';
import { DatabaseService } from '../database/database.service.js';
import { ProviderSetting, type SuperAdminChange } from '../settings/provider-setting.js';
import { MAP_ADAPTERS, MAP_PROVIDERS, type MapAdapter, type MapAsk, MapError, type MapLook, type MapPicture, type MapPlace, type MapProblem, type MapProviderId } from './map.types.js';

/** How Aangan comes: the map that needs no key. */
export const MAP_PROVIDER: MapProviderId = 'free';

/** How long the free map takes over after a problem; then the chosen company is tried again. */
const REST_MS: Record<Exclude<MapProblem, 'busy'>, number> = { limit: 2 * 60_000, keys: 10 * 60_000, down: 5 * 60_000 };
/** One lost request is not "down". */
const DOWN_AFTER = 3;
const ALERT_EVERY_MS = 60 * 60_000;

/**
 * Google sends a bill above its free amount, so we stop below it (CLAUDE.md section 14: nothing that costs money). One map opened
 * is counted as 50 pictures of the 100,000 free ones; searches: 5,000 are free. Ola: no card behind it, it stops by itself.
 */
export const GOOGLE_FREE = { opened: 1_800, searched: 4_500 } as const;
type Counted = keyof typeof GOOGLE_FREE;
/** The month of Google's bill (Pacific time): "2026-12". */
const MONTH = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' });

export interface FoundPlaces {
  /** Whose places these are: they may only stand on the map of the same company. */
  provider: MapProviderId;
  places: MapPlace[];
}

/**
 * The one Map Service (owner, 25/12/2026): which company draws the map and finds the places is Super Admin's switch. When it does not
 * answer, refuses our key or its limit is used up, the free map takes over by itself. A property keeps only its latitude and longitude, so
 * every pin stays where it is, whichever company draws.
 */
@Injectable()
export class MapService {
  private readonly logger = new Logger('Map');
  private readonly setting: ProviderSetting<MapProviderId>;
  private readonly resting = new Map<MapProviderId, number>();
  private readonly lost = new Map<MapProviderId, number>();
  private readonly alerted = new Map<string, number>();

  constructor(
    private readonly database: DatabaseService,
    @Inject(MAP_ADAPTERS) private readonly adapters: MapAdapter[],
  ) {
    this.setting = new ProviderSetting(database, 'map.provider', MAP_PROVIDERS, { action: 'map.provider.change', keysMissing: 'MAP_KEY_MISSING' });
  }

  /** The companies whose key is set. */
  available(): MapProviderId[] {
    return MAP_PROVIDERS.filter((id) => this.adapters.some((a) => a.id === id));
  }

  /** What Super Admin chose. */
  async provider(): Promise<MapProviderId> {
    return (await this.setting.read()) ?? MAP_PROVIDER;
  }

  /** Who draws at this moment: the chosen one, or the free map while that one rests. */
  async inUse(): Promise<MapProviderId> {
    const id = await this.provider();
    return this.adapters.some((a) => a.id === id) && (this.resting.get(id) ?? 0) <= Date.now() ? id : 'free';
  }

  async change(by: SuperAdminChange, next: MapProviderId): Promise<void> {
    await this.setting.change(by, next, this.available(), await this.provider());
    this.resting.delete(next);
    this.lost.delete(next);
  }

  async look(wanted?: MapProviderId): Promise<MapLook> {
    return this.withFree(wanted, 'opened', (adapter) => adapter.look());
  }

  async search(ask: MapAsk, wanted?: MapProviderId): Promise<FoundPlaces> {
    return this.withFree(wanted, 'searched', async (adapter) => ({ provider: adapter.id, places: await adapter.search(ask) }));
  }

  /** One company only, no other in its place: Super Admin tries it before he chooses it. */
  async tryOut<T>(id: MapProviderId, kind: Counted, work: (adapter: MapAdapter) => Promise<T>): Promise<T> {
    await this.count(id, kind);
    return work(this.adapter(id));
  }

  /** A picture of the company whose key stays with us. */
  async picture(z: number, x: number, y: number): Promise<MapPicture> {
    const adapter = this.adapters.find((a) => a.picture);
    if (!adapter?.picture) throw new MapError('keys', 'no company with pictures through our server');
    return this.watched(adapter, () => (adapter.picture as NonNullable<MapAdapter['picture']>)(z, x, y));
  }

  /** The chosen company's key, for the hourly check; null = the free map, nothing to check. */
  async toCheck(): Promise<MapAdapter | null> {
    const id = await this.provider();
    // Not chosen yet but the key is there: also said, so one knows it works before choosing it.
    return this.adapters.find((a) => a.id === id && id !== 'free') ?? this.adapters.find((a) => a.id !== 'free') ?? null;
  }

  private async withFree<T>(wanted: MapProviderId | undefined, kind: Counted, work: (adapter: MapAdapter) => Promise<T>): Promise<T> {
    const id = wanted === 'free' ? 'free' : await this.inUse();
    if (id !== 'free') {
      const adapter = this.adapter(id);
      try {
        const asked = async () => {
          await this.count(id, kind);
          return work(adapter);
        };
        // The address of the pictures alone proves nothing about the company.
        return await this.watched(adapter, asked, kind === 'searched');
      } catch (error) {
        if (!(error instanceof MapError)) throw error;
      }
    }
    return work(this.adapter('free'));
  }

  /** Remembers the problems of a company, so the free map takes over for everybody and not only for this one request. */
  private async watched<T>(adapter: MapAdapter, work: () => Promise<T>, proves = true): Promise<T> {
    try {
      const done = await work();
      if (proves) this.lost.delete(adapter.id);
      return done;
    } catch (error) {
      if (error instanceof MapError && error.problem !== 'busy') this.problem(adapter.id, error.problem, error.message);
      throw error;
    }
  }

  private problem(id: MapProviderId, problem: Exclude<MapProblem, 'busy'>, reason: string): void {
    const lost = (this.lost.get(id) ?? 0) + 1;
    this.lost.set(id, lost);
    if (problem === 'down' && lost < DOWN_AFTER) return;
    const now = Date.now();
    this.resting.set(id, now + REST_MS[problem]);
    const key = `${id}|${problem}`;
    if ((this.alerted.get(key) ?? 0) > now) return;
    this.alerted.set(key, now + ALERT_EVERY_MS);
    alertSuperAdmin(this.logger, `map "${id}" has a problem (${problem}: ${reason}); the free map takes over`, { kind: 'COMPANY', company: 'map' });
  }

  private adapter(id: MapProviderId): MapAdapter {
    const adapter = this.adapters.find((a) => a.id === id);
    if (!adapter) throw new MapError('keys', `no key for "${id}"`);
    return adapter;
  }

  private async count(id: MapProviderId, kind: Counted): Promise<void> {
    if (id !== 'google') return;
    const month = MONTH.format(new Date());
    const [opened, searched] = kind === 'opened' ? [1, 0] : [0, 1];
    const counted = await this.database.run({ kind: 'system', reason: 'count Google maps' }, (db) =>
      db.$executeRaw`INSERT INTO map_usage (month, opened, searched) VALUES (${month}, ${opened}, ${searched})
        ON CONFLICT (month) DO UPDATE SET opened = map_usage.opened + ${opened}, searched = map_usage.searched + ${searched}
        WHERE map_usage.opened + ${opened} <= ${GOOGLE_FREE.opened} AND map_usage.searched + ${searched} <= ${GOOGLE_FREE.searched}`,
    );
    if (counted !== 1) throw new MapError('limit', 'our own limit of this month is reached');
  }
}
