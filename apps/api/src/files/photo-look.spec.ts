import { readFile } from 'node:fs/promises';
import sharp, { type Sharp } from 'sharp';
import { describe, expect, it } from 'vitest';
import { photoLook, videoHints } from './photo-look.js';

const picture = (name: string) => readFile(new URL(`../../data/test-photos/${name}.webp`, import.meta.url));
const small = async (photo: Sharp) => sharp(await photo.toBuffer()).resize(480, 480, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 70 }).toBuffer();
const SENT = { width: 1200, height: 900 };
const apart = (a: bigint | null, b: bigint | null) => {
  if (a === null || b === null) throw new Error('no fingerprint');
  return BigInt.asUintN(64, a ^ b).toString(2).split('1').length - 1;
};

describe('photoLook', () => {
  it('knows a photo again: smaller, saved once more, a little lighter', async () => {
    const big = await picture('living');
    const { look, hints } = await photoLook(await small(sharp(big)), SENT);
    expect(hints).toEqual([]);
    for (const again of [sharp(big).resize(900).jpeg({ quality: 40 }), sharp(big).resize(600), sharp(big).linear(1.05, 4)]) expect(apart(look, (await photoLook(await small(again), SENT)).look)).toBeLessThanOrEqual(3);
  });

  it('keeps our own fifteen pictures apart', async () => {
    const names = ['bedroom', 'building', 'bungalow', 'factory', 'farm', 'flats', 'house', 'kitchen', 'living', 'office', 'plot', 'shop', 'tower'];
    const looks = await Promise.all(names.map(async (name) => (await photoLook(await picture(`${name}-small`), SENT)).look));
    for (const [i, a] of looks.entries()) for (const b of looks.slice(i + 1)) expect(apart(a, b)).toBeGreaterThan(8);
  });

  it('says what is wrong with one: small, dark, out of focus; nothing about a good one', async () => {
    const big = await picture('bungalow');
    const of = async (photo: Sharp, sent = SENT) => (await photoLook(await small(photo), sent)).hints;
    expect(await of(sharp(big))).toEqual([]);
    expect(await of(sharp(big), { width: 480, height: 360 })).toEqual(['SMALL']);
    expect(await of(sharp(big).linear(0.15, 0))).toEqual(['DARK']);
    expect(await of(sharp(big).blur(8))).toEqual(['BLURRY']);
  });

  it('gives no fingerprint to a picture of one colour', async () => {
    const plain = sharp({ create: { width: 800, height: 600, channels: 3, background: '#cccccc' } }).png();
    expect((await photoLook(await small(plain), SENT)).look).toBeNull();
  });

  it('finds a video of a few seconds too short', () => {
    expect([videoHints(3), videoHints(20), videoHints(null)]).toEqual([['SHORT'], [], []]);
  });
});
