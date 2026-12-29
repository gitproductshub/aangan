import { fill } from '../../i18n/config';
import type { Messages } from '../../i18n/en';

/** Tapped "Ask these shops" on the website: the question opens by itself after the login (`rememberTap`). */
export const SETUP_TAP = 'home-setup';
export const askText = (n: number, t: Messages['homeSetup']): string => (n === 1 ? t.askOne : fill(t.ask, { n }));
