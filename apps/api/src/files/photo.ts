import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

/** The small server has little memory: one photo at a time, nothing kept. */
sharp.cache(false);
sharp.concurrency(1);

const BIG = 1600;
const SMALL = 480;
const FACE = 640;
const FACE_SMALL = 192;
/** More dots than any phone makes; a "bomb" file is refused before it is opened. */
const MOST_PIXELS = 110_000_000;
const FORMATS = new Set(['jpeg', 'png', 'webp']);

export interface ReadyPhoto {
  big: Buffer;
  small: Buffer;
  width: number;
  height: number;
}

let logo: Promise<Buffer> | undefined;
let last: Promise<unknown> = Promise.resolve();

/**
 * A photo as a member sent it -> two new WebP pictures (V5-24): turned the right way, smaller, with the Aangan logo, and without
 * anything else that was in the file (GPS place, camera, hidden data). null = not a photo.
 */
export function readyPhoto(input: Buffer, /** Not on a photo that only its owner sees. */ { mark = true } = {}): Promise<ReadyPhoto | null> {
  const mine = last.then(() => make(input, mark).catch(() => null));
  last = mine;
  return mine;
}

/** One of our own photos for the preview of a link (WhatsApp, Facebook ...): a JPEG in the usual shape, because not every app shows WebP. */
export function previewPhoto(big: Buffer): Promise<Buffer> {
  const mine = last.then(() => sharp(big).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 72 }).toBuffer());
  last = mine.catch(() => null);
  return mine;
}

/** Pictures that stand for somebody: a face (a square around it), a logo (all of it, on white), the banner of a company (wide), an ad. */
const SHAPES = {
  FACE: { size: [FACE, FACE], small: [FACE_SMALL, FACE_SMALL], fit: 'cover' },
  LOGO: { size: [FACE, FACE], small: [FACE_SMALL, FACE_SMALL], fit: 'contain' },
  BANNER: { size: [1500, 500], small: [750, 250], fit: 'cover' },
  /** The ad on the public Home: small enough for a phone on 4G, where it stands on top. */
  AD: { size: [1200, 760], small: [720, 456], fit: 'cover' },
} as const;
export type PictureShape = keyof typeof SHAPES;

/** Such a picture as it was sent: two sizes, without our logo and without anything else that was in the file. */
export function shapedPhoto(input: Buffer, shape: PictureShape): Promise<{ big: Buffer; small: Buffer } | null> {
  const { size, small, fit } = SHAPES[shape];
  const cut = async ([across, high]: readonly [number, number]) => {
    if (!FORMATS.has((await sharp(input, { limitInputPixels: MOST_PIXELS }).metadata()).format ?? '')) throw new Error('not a photo');
    return sharp(input, { limitInputPixels: MOST_PIXELS, failOn: 'error' }).rotate().resize(across, high, { fit, position: fit === 'cover' ? 'attention' : 'centre', background: '#ffffff' }).flatten({ background: '#ffffff' }).toColourspace('srgb').webp({ quality: 80, effort: 1 }).toBuffer();
  };
  const mine = last.then(async () => ({ big: await cut(size), small: await cut(small) })).catch(() => null);
  last = mine;
  return mine;
}

async function make(input: Buffer, marks: boolean): Promise<ReadyPhoto | null> {
  const open = () => sharp(input, { limitInputPixels: MOST_PIXELS, failOn: 'error' });
  if (!FORMATS.has((await open().metadata()).format ?? '')) return null;
  const { data, info } = await open()
    .rotate()
    .resize(BIG, BIG, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const raw = { width: info.width, height: info.height, channels: info.channels };
  logo ??= readFile(new URL('../../data/watermark.svg', import.meta.url));
  const across = Math.round(Math.min(info.width * 0.24, 260));
  const mark = !marks || across < 40 ? null : await sharp(await logo, { density: 200 }).resize({ width: across }).png().toBuffer();
  const gap = Math.round(info.width * 0.02);
  const high = mark ? ((await sharp(mark).metadata()).height ?? 0) : 0;
  // With the logo the picture has a fourth channel; it is taken off again, and `raw` says three.
  const marked = await sharp(data, { raw })
    .composite(mark && high + gap < info.height ? [{ input: mark, left: info.width - across - gap, top: info.height - high - gap }] : [])
    .removeAlpha()
    .raw()
    .toBuffer();
  const big = await sharp(marked, { raw }).webp({ quality: 76, effort: 1 }).toBuffer();
  const small = await sharp(marked, { raw }).resize(SMALL, SMALL, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 70, effort: 1 }).toBuffer();
  return { big, small, width: info.width, height: info.height };
}
