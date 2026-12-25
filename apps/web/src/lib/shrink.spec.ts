import { describe, expect, it } from 'vitest';
import { videoQuality } from './shrink';

const MOST = 50 * 1024 * 1024;

describe('how clear a video may stay', () => {
  it.each([10, 60, 240, 600, 1800, 3600])('%i seconds always fit in one file', (seconds) => {
    const { picture, sound } = videoQuality(seconds, MOST);
    expect(((picture + sound) * seconds) / 8).toBeLessThan(MOST * 0.95);
  });
  it('short = 720p as before; the longer, the smaller the picture', () => {
    expect(videoQuality(60, MOST)).toMatchObject({ picture: 2_200_000, side: 1280 });
    const sides = [60, 240, 600, 1800].map((s) => videoQuality(s, MOST).side);
    expect(sides).toEqual([...sides].sort((a, b) => b - a));
    expect(sides.at(-1)).toBe(480);
  });
});
