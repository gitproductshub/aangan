import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
// First: it stands in for the Next.js router.
import { push, renderWithPrefs } from '../test-utils';
import { UnfinishedGuard } from '../components/UnfinishedGuard';
import { MESSAGES } from '../i18n/messages';
import { type LeaveText, useBackCloses, useUnfinished } from './unfinished';

// Owner rule 24/12/2026, every role: Back in the middle of work asks first; it never takes the screen away.

const root = path.join(__dirname, '..');
const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return sources(full);
    return e.name.endsWith('.tsx') && !e.name.endsWith('.spec.tsx') ? [full] : [];
  });
/** The one dialog that may ignore Back by itself: whoever opens the question holds Back already. */
const QUESTION = 'components/ConfirmDialog.tsx';
/** Cards in which nothing is typed, chosen or decided: Back closes them without a question. A new one comes here only with its reason. */
const ONLY_SHOWS: Record<string, string> = {
  'components/PolicyDialog.tsx': 'Terms / Privacy to read',
  'app/app/_admin/InfoCard.tsx': 'facts of one member or thing; its buttons open a card of their own',
  'app/(site)/_site/SpotCard.tsx': 'the properties of one place of the map (website)',
  'app/app/_property/HelpSheet.tsx': 'the help of one step of "Add property"',
  'app/app/_property/PhotoCard.tsx': 'one photo, big; Delete opens a card of its own',
  'app/app/Shell.tsx': 'the menu and the Plus sheet',
  'app/app/_support/HelpButton.tsx': 'questions and answers; "Report a problem" opens a card of its own',
};

const wait = () => act(() => new Promise((r) => setTimeout(r, 60)));
const back = async () => {
  await act(async () => window.history.back());
  await wait();
};
const mark = () => (window.history.state as { aanganWork?: number } | null)?.aanganWork ?? null;

function Card({ onClose, hold, over, text }: { onClose: () => void; hold?: boolean; over?: boolean; text?: LeaveText }) {
  useUnfinished(true, onClose, { hold, over, text });
  return <p>card</p>;
}
function Page(props: { hold?: boolean; over?: boolean; text?: LeaveText }) {
  const [open, setOpen] = useState<'none' | 'one' | 'two'>('none');
  return (
    <>
      <button onClick={() => setOpen('one')}>open</button>
      <button onClick={() => setOpen('two')}>next card</button>
      <button onClick={() => setOpen('none')}>done</button>
      {open !== 'none' ? <Card key={open} onClose={() => setOpen('none')} {...props} /> : null}
      <UnfinishedGuard />
    </>
  );
}
const press = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await wait();
};

describe('Back in the middle of work (owner rule 24/12/2026)', () => {
  afterEach(async () => {
    cleanup();
    await new Promise((r) => setTimeout(r, 60));
  });

  it('every component with a dialog holds Back: it asks, or it is on the reviewed list of cards that only show something', () => {
    const dialogs = sources(root)
      .map((file) => ({ file: path.relative(root, file), text: readFileSync(file, 'utf8') }))
      .filter(({ text }) => /aria-modal/.test(text));
    expect(dialogs.length).toBeGreaterThan(5);
    const wrong = dialogs.filter(({ file, text }) => file !== QUESTION && !(ONLY_SHOWS[file] ? /\buseBackCloses\(/ : /\buseUnfinished\(/).test(text));
    expect(wrong.map(({ file }) => file)).toEqual([]);
    expect([QUESTION, ...Object.keys(ONLY_SHOWS)].filter((f) => !dialogs.some(({ file }) => file === f))).toEqual([]);
    // Nothing can be typed in a card that Back closes without a question.
    const typed = sources(root).filter((file) => {
      const text = readFileSync(file, 'utf8');
      return /\buseBackCloses\(/.test(text) && /<(input|textarea|select|TextField|EmailField|PhoneField)\b/.test(text);
    });
    expect(typed).toEqual([]);
  });

  it.each(['en', 'hi', 'gu'] as const)('%s: asks; No keeps the card, Yes closes it, and the next Back is a normal one', async (locale) => {
    const t = MESSAGES[locale].unfinished;
    window.history.pushState({ before: true }, '');
    window.history.pushState({ page: true }, '');
    renderWithPrefs(<Page />, { locale });
    await press('open');
    expect(mark()).toBe(0);
    await back();
    expect(screen.getByRole('alertdialog', { name: t.title }).textContent).toContain(t.sub);
    // Again, while it asks: nothing changes.
    await back();
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    await press(t.stay);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByText('card')).toBeTruthy();
    expect(mark()).toBe(0);
    await back();
    await press(t.leave);
    expect(screen.queryByText('card')).toBeNull();
    expect(window.history.state).toMatchObject({ page: true });
    await back();
    expect(window.history.state).toEqual({ before: true });
  });

  it('one card in the place of another keeps the hold; finished = the entry of the page is back', async () => {
    window.history.pushState({ page: 2 }, '');
    renderWithPrefs(<Page />);
    await press('open');
    const length = window.history.length;
    await press('next card');
    expect([mark(), window.history.length]).toEqual([0, length]);
    await press('done');
    expect(window.history.state).toMatchObject({ page: 2, aanganWork: 10 });
  });

  it('while a request is on its way Back changes nothing; when it is over it closes without a question; own words are used', async () => {
    const view = renderWithPrefs(<Page hold />);
    await press('open');
    await back();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByText('card')).toBeTruthy();
    view.unmount();
    await wait();
    const over = renderWithPrefs(<Page over />);
    await press('open');
    await back();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByText('card')).toBeNull();
    over.unmount();
    renderWithPrefs(<Page text={{ title: 'Stop it?', sub: 'Gone.', stay: 'No', leave: 'Yes' }} />);
    await press('open');
    await back();
    expect(screen.getByRole('alertdialog', { name: 'Stop it?' })).toBeTruthy();
  });

  it('a page with changes that are not saved: Yes goes to the page before', async () => {
    window.history.pushState({ before: 3 }, '');
    window.history.pushState({ page: 3 }, '');
    const never = vi.fn();
    function Form() {
      useUnfinished(true, 'page');
      return <UnfinishedGuard />;
    }
    renderWithPrefs(<Form />);
    window.addEventListener('popstate', never);
    await wait();
    await back();
    expect(never).not.toHaveBeenCalled();
    await press(MESSAGES.en.unfinished.leave);
    await waitFor(() => expect(window.history.state).toEqual({ before: 3 }));
    expect(never).toHaveBeenCalledTimes(1);
    window.removeEventListener('popstate', never);
  });

  it('a card that only shows something: Back closes only it, also over open work; the page stays', async () => {
    window.history.pushState({ before: 5 }, '');
    window.history.pushState({ page: 5 }, '');
    function View() {
      const [work, setWork] = useState(false);
      const [view, setView] = useState(false);
      return (
        <>
          <button onClick={() => setWork(true)}>work</button>
          <button onClick={() => setView(true)}>view</button>
          {work ? <Card onClose={() => setWork(false)} /> : null}
          {view ? <Shown onClose={() => setView(false)} /> : null}
          <UnfinishedGuard />
        </>
      );
    }
    function Shown({ onClose }: { onClose: () => void }) {
      useBackCloses(true, onClose);
      return <p>shown</p>;
    }
    renderWithPrefs(<View />);
    for (let i = 0; i < 2; i++) {
      await press('view');
      expect(mark()).toBe(0);
      await back();
      expect([screen.queryByText('shown'), screen.queryByRole('alertdialog')]).toEqual([null, null]);
      expect(window.history.state).toMatchObject({ page: 5, aanganWork: 10 });
    }
    await press('work');
    await press('view');
    await back();
    expect(screen.queryByText('shown')).toBeNull();
    expect([screen.queryByRole('alertdialog'), mark()]).toEqual([null, 0]);
    await back();
    await press(MESSAGES.en.unfinished.leave);
    expect(window.history.state).toMatchObject({ page: 5 });
    await back();
    expect(window.history.state).toEqual({ before: 5 });
  });

  it('a link in an open card: first the layers go, then it is followed; one to the open page closes the card', async () => {
    window.history.pushState({ page: 6 }, '');
    push.mockClear();
    push.mockImplementation(() => expect(mark()).toBe(10));
    const heard = vi.fn();
    const other = { href: '/app/other?x=1' };
    function View() {
      const [on, setOn] = useState(false);
      useBackCloses(on, () => setOn(false));
      return (
        <>
          <button onClick={() => setOn(true)}>view</button>
          {on ? <a {...other} onClick={heard}>other page</a> : null}
          {on ? <a href={window.location.pathname}>this page</a> : null}
          <UnfinishedGuard />
        </>
      );
    }
    renderWithPrefs(<View />);
    await press('view');
    fireEvent.click(screen.getByText('other page'));
    await wait();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(push.mock.calls).toEqual([['/app/other?x=1']]);
    cleanup();
    await wait();
    renderWithPrefs(<View />);
    await press('view');
    fireEvent.click(screen.getByText('this page'));
    await wait();
    expect(screen.queryByText('this page')).toBeNull();
    expect(push).toHaveBeenCalledTimes(2);
  });

  it('a Back that has just opened the screen of this work ("Change number", then Back) does not close it', async () => {
    let first = true;
    // Like the router, which hears of Back before we do and shows the page of the questions at once.
    const router = () => {
      if (first) flushSync(() => screen.getByRole('button', { name: 'open' }).click());
      first = false;
    };
    window.addEventListener('popstate', router, true);
    renderWithPrefs(<Page over />);
    await wait();
    const pop = new PopStateEvent('popstate', { state: { aanganWork: 10 } });
    // As in a browser: counted from the start of the page (jsdom gives the date).
    Object.defineProperty(pop, 'timeStamp', { value: performance.now() });
    window.dispatchEvent(pop);
    expect(screen.queryByText('card')).not.toBeNull();
    await wait();
    window.removeEventListener('popstate', router, true);
    expect(screen.queryByText('card')).not.toBeNull();
    // The next Back is for it.
    await back();
    expect(screen.queryByText('card')).toBeNull();
  });

  it('left behind by a reload or a link: taken away without a question', async () => {
    window.history.pushState({ page: 4 }, '');
    const first = renderWithPrefs(<Page />);
    await press('open');
    window.history.pushState({ other: true }, '');
    first.unmount();
    renderWithPrefs(<Page />);
    await back();
    expect(window.history.state).toMatchObject({ page: 4, aanganWork: 10 });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
