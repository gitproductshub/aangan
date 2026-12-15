'use client';

import { IconButton } from './IconButton';
import { ICON } from './icons';
import { usePreferences } from './PreferencesProvider';

/** Header theme button: Light <-> Dark (Common p4). "Auto" is chosen in Settings; this button then sets a fixed theme. */
export function ThemeToggle({ size = 44 }: { size?: 44 | 40 }) {
  const { shownTheme, setTheme, messages } = usePreferences();
  const dark = shownTheme === 'dark';
  return (
    <IconButton
      size={size}
      icon={dark ? ICON.sun : ICON.moon}
      label={dark ? messages.common.light : messages.common.dark}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    />
  );
}
