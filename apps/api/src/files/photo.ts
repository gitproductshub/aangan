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
export function readyPhoto(input: Buffer, /** Not on a photo that only its owner sees. */ { mark = true }: { mark?: boolean | /** The sign of the branding (SVG). */ Buffer } = {}): Promise<ReadyPhoto | null> {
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

/** Room of a logo: as wide as the name beside our own mark, clear on every screen. */
const LOGO_ROOM = [720, 160] as const;
/** Logo or app icon of the branding (Phase 10.12), as PNG so that what is see-through stays so; the empty edge of a logo goes. null = not a photo. */
export function brandPhoto(input: Buffer, isLogo: boolean): Promise<{ big: Buffer; small: Buffer } | null> {
  const open = () => sharp(input, { limitInputPixels: MOST_PIXELS, failOn: 'error' });
  const mine = last
    .then(async () => {
      if (!FORMATS.has((await open().metadata()).format ?? '')) throw new Error('not a photo');
      const turned = await open().rotate().toColourspace('srgb').png().toBuffer();
      if (isLogo) {
        const cut = await sharp(turned).trim().png().toBuffer().catch(() => turned);
        const [across, high] = LOGO_ROOM;
        const size = (by: number) => sharp(cut).resize(across / by, high / by, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
        return { big: await size(1), small: await size(2) };
      }
      const size = (side: number) => sharp(turned).resize(side, side, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      return { big: await size(512), small: await size(192) };
    })
    .catch(() => null);
  last = mine;
  return mine;
}

/** An app icon for a phone that cuts its own shape out of it (or fills what is empty): the picture smaller, on its own background. */
export function iconOnGround(icon: Buffer, side: number, share: number): Promise<Buffer> {
  const mine = last.then(async () => {
    const [r = 255, g = 255, b = 255, seen = 0] = await sharp(icon).ensureAlpha().extract({ left: 1, top: 1, width: 1, height: 1 }).raw().toBuffer();
    const background = seen > 250 ? { r, g, b } : { r: 255, g: 255, b: 255 };
    const inside = Math.round(side * share);
    return sharp({ create: { width: side, height: side, channels: 3, background } })
      .composite([{ input: await sharp(icon).resize(inside, inside).png().toBuffer() }])
      .png()
      .toBuffer();
  });
  last = mine.catch(() => null);
  return mine;
}

/** The sign on photos for a name of its own (Phase 10.12): its logo on a quiet plate, or without a logo only the house, never our name. */
export function ownMark(picture: Buffer | null, /** Made for a dark background. */ onDark: boolean): Buffer {
  const plate = (across: number, fill: string, inside: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 146 38" width="146" height="38"><rect x="${146 - across}" width="${across}" height="38" rx="19" ${fill}/>${inside}</svg>`);
  if (!picture) return plate(50, 'fill="#04222a" fill-opacity=".5"', '<g transform="translate(109 7)" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l-2 0l9-9l9 9l-2 0"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/><path d="M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6"/></g>');
  return plate(146, onDark ? 'fill="#04222a" fill-opacity=".5"' : 'fill="#fff" fill-opacity=".78"', `<image x="16" y="7" width="114" height="24" href="data:image/png;base64,${picture.toString('base64')}"/>`);
}

async function make(input: Buffer, marks: boolean | Buffer): Promise<ReadyPhoto | null> {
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
  if (marks === true) logo ??= readFile(new URL('../../data/watermark.svg', import.meta.url));
  const across = Math.round(Math.min(info.width * 0.24, 260));
  const mark = !marks || across < 40 ? null : await sharp(marks === true ? await logo : marks, { density: 200 }).resize({ width: across }).png().toBuffer();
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
