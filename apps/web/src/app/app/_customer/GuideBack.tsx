import { useBackCloses, useUnfinished } from '../../../lib/unfinished';

/** While a later question is open, Back opens the question before it; every answer stays (Guide holds them): nothing to ask. */
export function StepBack({ onBack }: { onBack: () => void }) {
  useBackCloses(true, onBack);
  return null;
}
/** The first question, opened again from Home: Back asks when an answer is already changed, else it just closes. */
export function FirstBack({ changed, onClose }: { changed: boolean; onClose: () => void }) {
  useUnfinished(true, onClose, { over: !changed });
  return null;
}
