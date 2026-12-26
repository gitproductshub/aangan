import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithPrefs } from '../test-utils';
import { useToast } from './Toast';

const SRC = path.join(import.meta.dirname, '..');
const calls = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((f) => /\.tsx?$/.test(f) && !/\.spec\.|components\/Toast\.tsx$/.test(f))
  .flatMap((f) => [...readFileSync(path.join(SRC, f), 'utf8').matchAll(/\btoast\((?!\))[^\n]*/g)].map((m) => `${f}: ${m[0]}`));

/** Owner rule 26/12/2026: the black message is always one line. e2e/tests/toast.spec.ts measures every text at 360px in en / hi / gu. */
describe('the black message', () => {
  it('every text it can say is measured: a new call goes into the list of e2e/tests/toast.spec.ts, then this number is changed', () => {
    expect(calls).toHaveLength(112);
  });
  it('a name of a person goes in on its own, so only the name is ever cut', () => {
    expect(calls.filter((c) => /toast\(`[^`]*[nN]ame\}/.test(c))).toEqual([]);
    function Say() {
      const toast = useToast();
      return <button onClick={() => toast({ name: 'Rameshbhai Patel', text: 'Blocked' })}>go</button>;
    }
    renderWithPrefs(<Say />);
    act(() => void fireEvent.click(screen.getByText('go')));
    expect(screen.getByRole('status').textContent).toBe('Rameshbhai Patel: Blocked');
    expect(screen.getByText('Rameshbhai Patel').tagName).toBe('SPAN');
  });
});
