export type Query = Promise<Record<string, string | string[] | undefined>>;

/** One value from the address of a page; written twice = the first one. */
export const one = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? '') : (value ?? ''));
/** The value only when it is one of these; anything else in the address is ignored. */
export const oneOf = <T extends string>(value: string | string[] | undefined, known: readonly T[]): T | null => known.find((k) => k === one(value)) ?? null;
