import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const FAKE_OLA_KEY = 'test-ola-key';
export const FAKE_GOOGLE_KEYS = { browser: 'test-google-browser', server: 'test-google-server' };

/** One dot; the browser stretches it over the whole picture. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const FAKE_PLACES = [
  { name: 'Zanzarda Road', detail: 'Zanzarda, Junagadh, Gujarat', lat: 21.5312, lng: 70.4461 },
  { name: 'Shantivan Apartment', detail: 'Zanzarda Road, Junagadh, Gujarat', lat: 21.5334, lng: 70.4428 },
];
/** Only the free map knows this one: so a test sees who answered. */
const ONLY_FREE = { name: 'Bhavnath Taleti', detail: 'Junagadh, Gujarat', lat: 21.5265, lng: 70.4945 };

/** A stand-in for Ola Maps, Google Maps and the free search in tests (the free map's pictures come straight from the browser). */
export class FakeMaps {
  /** Every request, without our keys. */
  readonly asked: { path: string; query: Record<string, string>; agent: string }[] = [];
  /** Ola (or Google) answers everything with this status. */
  broken: number | null = null;
  private server: Server | undefined;

  async start(port = 0): Promise<string> {
    const server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c: Buffer) => (raw += c.toString()));
      req.on('end', () => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const query = Object.fromEntries(url.searchParams);
        const { api_key: ola, key: browser, ...rest } = query;
        this.asked.push({ path: url.pathname, query: rest, agent: String(req.headers['user-agent']) });
        const json = (body: unknown, status = 200) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(body));
        };
        const find = (text: string, places = FAKE_PLACES) => places.filter((p) => p.name.toLowerCase().includes(text.toLowerCase().split(',')[0]?.trim() ?? ''));
        if (url.pathname === '/free/search') {
          return json(find(query.q ?? '', [...FAKE_PLACES, ONLY_FREE]).map((p) => ({ name: p.name, display_name: `${p.name}, ${p.detail}`, lat: String(p.lat), lon: String(p.lng) })));
        }
        if (this.broken) return json({ message: 'no' }, this.broken);
        if (url.pathname.startsWith('/ola/')) {
          if (ola !== FAKE_OLA_KEY) return json({ message: 'no' }, 401);
          if (url.pathname.endsWith('.png')) {
            res.setHeader('Content-Type', 'image/png');
            return res.end(PNG);
          }
          return json({ status: 'ok', predictions: find(query.input ?? '').map((p) => ({ description: `${p.name}, ${p.detail}`, structured_formatting: { main_text: p.name, secondary_text: p.detail }, geometry: { location: { lat: p.lat, lng: p.lng } } })) });
        }
        if (url.pathname === '/tiles/v1/createSession') {
          return browser === FAKE_GOOGLE_KEYS.browser ? json({ session: 'session-1', expiry: String(Math.floor(Date.now() / 1000) + 14 * 86_400) }) : json({}, 403);
        }
        if (url.pathname === '/places/v1/places:searchText') {
          if (req.headers['x-goog-api-key'] !== FAKE_GOOGLE_KEYS.server) return json({}, 403);
          const { textQuery } = JSON.parse(raw) as { textQuery: string };
          return json({ places: find(textQuery).map((p) => ({ displayName: { text: p.name }, formattedAddress: p.detail, location: { latitude: p.lat, longitude: p.lng } })) });
        }
        return json({}, 404);
      });
    });
    this.server = server;
    await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => (this.server ? this.server.close(() => resolve()) : resolve()));
  }
}

/** The settings that point the API to this stand-in. */
export const fakeMapsEnv = (address: string): Record<string, string> => ({
  OLA_MAPS_URL: `${address}/ola`,
  GOOGLE_TILES_URL: `${address}/tiles`,
  GOOGLE_PLACES_URL: `${address}/places`,
  FREE_SEARCH_URL: `${address}/free`,
});
