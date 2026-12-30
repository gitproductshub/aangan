import { isDeepStrictEqual } from 'node:util';

export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];
const isObject = (v: unknown): v is Record<string, Json> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * How a setting looks when ONE change of it is taken back (Phase 10.6): only what that change touched goes back, whatever was changed in the same setting
 * since then stays. Lists (what is off) by their entries, objects by their fields, everything else as a whole.
 */
export function undone(now: Json | undefined, from: Json | undefined, to: Json | undefined): Json | undefined {
  if (isObject(now) && isObject(from) && isObject(to)) {
    const next = { ...now };
    for (const key of new Set([...Object.keys(from), ...Object.keys(to)])) {
      if (isDeepStrictEqual(from[key], to[key])) continue;
      const value = undone(now[key], from[key], to[key]);
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
    return next;
  }
  if (Array.isArray(now) && Array.isArray(from) && Array.isArray(to)) {
    return [...now.filter((x) => from.includes(x) || !to.includes(x)), ...from.filter((x) => !to.includes(x) && !now.includes(x))];
  }
  return from;
}
