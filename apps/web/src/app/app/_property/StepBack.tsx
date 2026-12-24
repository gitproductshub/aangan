import { useUnfinished } from '../../../lib/unfinished';

/** The first step: every answer is saved, so Back just leaves. Only when saving failed (no network) it asks first. */
export function LeaveBack({ notSaved }: { notSaved: boolean }) {
  useUnfinished(notSaved, 'page');
  return null;
}
