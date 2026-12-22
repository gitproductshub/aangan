// Icon paths copied from the locked UI (24x24, stroke icons).
import type { SVGProps } from 'react';

export const ICON = {
  globe: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3.6 9h16.8M3.6 15h16.8M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18',
  moon: 'M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1-8.313-12.454z',
  sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM3 12h1M20 12h1M12 3v1M12 20v1M5.6 5.6l.7.7M17.7 17.7l.7.7M5.6 18.4l.7-.7M17.7 6.3l.7-.7',
  chevronLeft: 'M15 6l-6 6l6 6',
  chevronRight: 'M9 6l6 6l-6 6',
  chevronDown: 'M6 9l6 6l6-6',
  arrowUp: 'M12 5v14M18 11l-6-6M6 11l6-6',
  close: 'M6 6l12 12M18 6L6 18',
} as const;

export function Icon({
  path,
  size = 18,
  strokeWidth = 2,
  ...rest
}: { path: string; size?: number; strokeWidth?: number } & Omit<SVGProps<SVGSVGElement>, 'path'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={path} />
    </svg>
  );
}
