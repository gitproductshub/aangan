/** The day in India at this moment, "2026-12-26": days are counted there, wherever the server stands. */
export const indiaDay = (at: Date): string => new Date(at.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
