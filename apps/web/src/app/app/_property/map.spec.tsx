import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs } from '../../../test-utils';
import { MapSettings } from '../_admin/MapSettings';
import { MapSearch } from './MapSearch';
import type { FoundPlace, MapLook } from './useMap';
import { useWhereIAm } from './useWhereIAm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
// The real map runs in the browser tests (e2e/tests/map.spec.ts).
vi.mock('./MapView', () => ({ MapView: () => <div>the map</div> }));

const LOOK: MapLook = { provider: 'free', tiles: '', maxZoom: 19, credits: null, typing: false };
const PLACE: FoundPlace = { name: 'Zanzarda Road', detail: 'Junagadh', lat: 21.5312, lng: 70.4461 };
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Search on the map (owner, 25/12/2026)', () => {
  const show = (typing: boolean, search = vi.fn(async () => ({ places: [PLACE] }) as { places: FoundPlace[] } | { problem: 'busy' })) => {
    const onPlace = vi.fn();
    renderWithPrefs(<MapSearch look={{ ...LOOK, typing }} near={{ lat: 21, lng: 70 }} city="Junagadh" search={search} onPlace={onPlace} />, { locale: 'en' });
    return { search, onPlace, field: screen.getByRole('searchbox') };
  };
  const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

  it('free map: never while typing (its rules), only with the button or Enter; a tap takes the place', async () => {
    const { search, onPlace, field } = show(false);
    type(field, 'Zanzarda');
    await wait(5_000);
    expect(search).not.toHaveBeenCalled();
    fireEvent.submit(field);
    await wait(0);
    expect(search).toHaveBeenCalledWith('Zanzarda', { lat: 21, lng: 70 }, 'Junagadh');
    fireEvent.click(screen.getByRole('button', { name: /Zanzarda Road/ }));
    expect(onPlace).toHaveBeenCalledWith(PLACE);
    expect((field as HTMLInputElement).value).toBe('Zanzarda Road');
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('Ola: once typing stops, from 3 letters on; not again for the place just taken', async () => {
    const { search, field } = show(true);
    type(field, 'Za');
    await wait(1_000);
    expect(search).not.toHaveBeenCalled();
    type(field, 'Zan');
    await wait(200);
    type(field, 'Zanz');
    await wait(1_000);
    expect(search.mock.calls.map((c) => (c as unknown[])[0])).toEqual(['Zanz']);
    fireEvent.click(screen.getByRole('button', { name: /Zanzarda Road/ }));
    await wait(2_000);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('nothing found, and too many at once, are said in plain words; an answer to older words is thrown away', async () => {
    const answers = [{ places: [] }, { problem: 'busy' as const }];
    const { field } = show(false, vi.fn(async () => answers.shift()!));
    for (const said of ['Not found. Try the road or the area name.', 'Many are searching now. Try again in a moment.']) {
      type(field, `${said.length} words`);
      fireEvent.submit(field);
      await wait(0);
      expect(screen.getByText(said).getAttribute('role')).toBe('status');
    }
    type(field, 'other words');
    expect(screen.queryByText('Many are searching now. Try again in a moment.')).toBeNull();
  });
});

describe('"Where I am now" (owner, 25/12/2026)', () => {
  type Tell = (metres: number, lat: number) => void;
  let tell: Tell;
  let fail: (code: number) => void;
  const clearWatch = vi.fn();
  const places: number[] = [];
  function Me() {
    const me = useWhereIAm(({ lat }) => places.push(lat));
    return (
      <button type="button" onClick={me.ask}>
        {me.asking ? 'asking' : 'still'} {me.around?.metres ?? '-'} {me.problem ?? '-'}
      </button>
    );
  }
  const said = () => screen.getByRole('button').textContent;
  beforeEach(() => {
    places.length = 0;
    clearWatch.mockReset();
    vi.stubGlobal('navigator', {
      geolocation: {
        clearWatch,
        watchPosition: (ok: PositionCallback, no: PositionErrorCallback) => {
          tell = (accuracy, latitude) => act(() => ok({ coords: { accuracy, latitude, longitude: 70 } } as GeolocationPosition));
          fail = (code) => act(() => no({ code } as GeolocationPositionError));
          return 7;
        },
      },
    });
    render(<Me />);
    fireEvent.click(screen.getByRole('button'));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('takes the best answer of a few seconds, not the first one, and never a worse one', async () => {
    tell(900, 1);
    tell(60, 2);
    tell(300, 3);
    expect(said()).toBe('asking 60 -');
    expect(places).toEqual([1, 2]);
    await wait(8_000);
    expect(said()).toBe('still 60 -');
    expect(clearWatch).toHaveBeenCalledWith(7);
  });
  it('stops at once when it is good enough for one house', () => {
    tell(9, 1);
    expect(said()).toBe('still 9 -');
  });
  it('not allowed, or no answer at all: said so', async () => {
    fail(1);
    expect(said()).toBe('still - denied');
    fireEvent.click(screen.getByRole('button'));
    await wait(15_000);
    expect(said()).toBe('still - none');
  });
});

describe('Aangan control > Map', () => {
  const show = async (setting: object) => {
    const sent: unknown[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (init?.method === 'POST') {
        sent.push(JSON.parse(String(init.body)));
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify(String(url).endsWith('/admin/map') ? setting : LOOK));
    });
    renderWithPrefs(<MapSettings />, { locale: 'en' });
    await wait(0);
    return sent;
  };
  const one = (name: RegExp) => screen.getByRole('radio', { name });

  it('a company without a key cannot be chosen; the chosen one is tried and saved', async () => {
    const sent = await show({ provider: 'free', inUse: 'free', available: ['ola', 'free'], defaults: { provider: 'free' } });
    expect((one(/^Google Maps/) as HTMLButtonElement).disabled).toBe(true);
    expect(one(/^Google Maps/).textContent).toContain('No key yet');
    expect(one(/^Free map/).textContent).toContain('Used now');
    expect(screen.getByText('These are the default settings.')).toBeTruthy();
    fireEvent.click(one(/^Ola Maps/));
    await wait(0);
    expect(screen.getByRole('region', { name: 'Try it here' }).textContent).toContain('Try it here: Ola Maps');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const card = screen.getByRole('dialog', { name: 'Change the map provider?' });
    expect(card.textContent).toContain('Free map → Ola Maps');
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'As it was' } });
    fireEvent.click([...card.querySelectorAll('button')].find((b) => b.textContent === 'Save')!);
    await wait(0);
    expect(sent).toEqual([{ provider: 'ola', reason: 'As it was' }]);
  });
  it('the chosen company does not answer: said, and the way back to default is there', async () => {
    await show({ provider: 'ola', inUse: 'free', available: ['ola', 'free'], defaults: { provider: 'free' } });
    expect(screen.getByText('Ola Maps does not answer now. The free map is used until it works again.')).toBeTruthy();
    expect(one(/^Ola Maps/).textContent).toContain('Has a problem now');
    expect(screen.getByRole('button', { name: 'Reset to default' })).toBeTruthy();
  });
});
