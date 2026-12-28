'use client';

import { type ReactNode, useCallback, useState } from 'react';

/** A photo of a property; when it does not come (its link is over, no internet), `instead` stands there. */
export function Photo({ src, wide, first = false, instead = null }: { src: string; /** The bigger one, for the screen of a computer. */ wide?: string; /** Seen at once: not loaded late. */ first?: boolean; instead?: ReactNode }) {
  const [gone, setGone] = useState(false);
  // It may have failed before this page could listen.
  const broken = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0) setGone(true);
  }, []);
  if (gone) return instead;
  const img = <img src={src} alt="" loading={first ? 'eager' : 'lazy'} fetchPriority={first ? 'high' : undefined} ref={broken} onError={() => setGone(true)} />;
  return wide ? (
    <picture>
      <source media="(min-width: 900px)" srcSet={wide} />
      {img}
    </picture>
  ) : (
    img
  );
}
