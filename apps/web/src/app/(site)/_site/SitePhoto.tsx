'use client';

import { type ReactNode, useCallback, useState } from 'react';

/** A photo of a property; when it does not come (its link is over, no internet), `instead` stands there. */
export function SitePhoto({ src, first = false, instead = null }: { src: string; /** Seen at once: not loaded late. */ first?: boolean; instead?: ReactNode }) {
  const [gone, setGone] = useState(false);
  // It may have failed before this page could listen.
  const broken = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0) setGone(true);
  }, []);
  return gone ? instead : <img src={src} alt="" loading={first ? 'eager' : 'lazy'} fetchPriority={first ? 'high' : undefined} ref={broken} onError={() => setGone(true)} />;
}
