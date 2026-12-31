import { useEffect } from 'react';

/** Back from the page of a payment company: it may need a moment. Asked now, soon again and then slower, for about two minutes; after that the server goes on by itself. */
const AFTER = [0, 4, 8, 14, 22, 32, 45, 60, 80, 100, 120];

/** `ask` says true when nothing more has to be asked. */
export function useAskAgain(on: boolean, ask: () => Promise<boolean>, onOver: () => void): void {
  useEffect(() => {
    if (!on) return;
    let left = false;
    let timer: ReturnType<typeof setTimeout>;
    const go = async (n: number): Promise<void> => {
      if (left || (await ask()) || left) return;
      if (n + 1 === AFTER.length) return onOver();
      timer = setTimeout(() => void go(n + 1), (AFTER[n + 1]! - AFTER[n]!) * 1000);
    };
    void go(0);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [on, ask, onOver]);
}
