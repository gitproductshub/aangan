'use client';

import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import type { SitePlace } from './site-types';

/** The cities, or the areas `of` one; nothing yet for ''. */
export function usePlaces(of?: string): SitePlace[] {
  const [found, setFound] = useState<{ of: string; list: SitePlace[] } | null>(null);
  const path = `/site/places${of === undefined ? '' : `?of=${of}`}`;
  useEffect(() => {
    if (of !== '') void api<SitePlace[]>(path).then((res) => res.ok && setFound({ of: path, list: res.data }));
  }, [of, path]);
  return found?.of === path ? found.list : [];
}
