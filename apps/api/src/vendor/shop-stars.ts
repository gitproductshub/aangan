import { FEWEST_RATINGS, type ShopRatingPoint, ratingPoints } from '@aangan/validation';
import type { Db } from '../database/database.service.js';

/** What customers say of a shop (P6 "Rating and review"; Phase 8.4): only all of them together, never who said it. */
export interface ShopStars {
  /** How many customers gave stars. */
  n: number;
  /** The average, from three on; before that nobody sees more than the number. */
  stars: number | null;
  /** How many gave one, two ... five stars. */
  spread: number[];
  /** The ready words, the most said first. */
  points: { point: ShopRatingPoint; n: number }[];
  /** Own words of customers that Aangan has looked at, the newest first; nobody's name. */
  words: { text: string; at: string }[];
}
const MOST_WORDS = 10;
const KNOWN: readonly string[] = [...ratingPoints(5, true), ...ratingPoints(1, true)];

/** The average of these shops, from three ratings on. For the lists: one question, however many shops. The caller reads as the system. */
export async function starsOf(db: Db, ids: string[]): Promise<{ id: string; stars: number; n: number }[]> {
  const rows = await db.$queryRaw<{ id: string; stars: unknown; n: bigint }[]>`
    SELECT s.id, round(avg(r.stars), 1) AS stars, count(*) AS n FROM vendor_shops s JOIN ratings r ON r.to_id = s.user_id AND r.is_test = s.is_test AND r.taken_out_at IS NULL
      WHERE s.id = ANY(${ids}::uuid[]) GROUP BY s.id HAVING count(*) >= ${FEWEST_RATINGS}`;
  return rows.map((r) => ({ id: r.id, stars: Number(r.stars), n: Number(r.n) }));
}

export async function shopStars(db: Db, userId: string): Promise<ShopStars> {
  const rows = await db.$queryRaw<{ stars: number; n: bigint; points: string[] | null }[]>`
    SELECT r.stars, count(DISTINCT r.id) AS n, array_agg(p.point) FILTER (WHERE p.point IS NOT NULL) AS points
      FROM ratings r JOIN vendor_shops s ON s.user_id = r.to_id AND s.is_test = r.is_test AND r.taken_out_at IS NULL LEFT JOIN LATERAL unnest(r.points) AS p(point) ON true
      WHERE r.to_id = ${userId}::uuid GROUP BY r.stars`;
  const spread = [1, 2, 3, 4, 5].map((k) => Number(rows.find((r) => r.stars === k)?.n ?? 0));
  const n = spread.reduce((all, x) => all + x, 0);
  if (n < FEWEST_RATINGS) return { n, stars: null, spread: [], points: [], words: [] };
  const words = await db.$queryRaw<{ text: string; at: Date }[]>`
    SELECT r.words AS text, r.words_at AS at FROM ratings r JOIN vendor_shops s ON s.user_id = r.to_id AND s.is_test = r.is_test
      WHERE r.to_id = ${userId}::uuid AND r.words_state = 'SHOWN' AND r.taken_out_at IS NULL ORDER BY r.words_at DESC, r.id DESC LIMIT ${MOST_WORDS}`;
  const said = rows.flatMap((r) => r.points ?? []);
  const points = KNOWN.map((point) => ({ point: point as ShopRatingPoint, n: said.filter((p) => p === point).length })).filter((p) => p.n > 0);
  return { n, stars: Math.round((spread.reduce((all, x, i) => all + x * (i + 1), 0) / n) * 10) / 10, spread, points: points.sort((a, b) => b.n - a.n), words: words.map((w) => ({ text: w.text, at: w.at.toISOString() })) };
}
