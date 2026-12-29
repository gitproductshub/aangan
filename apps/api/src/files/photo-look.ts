import sharp from 'sharp';

/** What a computer can say about a photo or a video; a person decides (P7 "Photo / video ki quality check"; Phase 9.8). */
export type PhotoHint = 'SMALL' | 'DARK' | 'BLURRY' | 'SHORT';
/** The longer side of a photo as it was sent, and the seconds of a video. */
const SMALL_SIDE = 700;
const SHORT_SECONDS = 5;
/** Of 255; and how much fine detail the small picture has (tried with our own pictures: sharp 1.1 and more, out of focus 0.5 and less). */
const DARK_BELOW = 45;
const BLURRY_BELOW = 0.7;
/** The lower part has our logo, which is sharp and bright in every photo. */
const ABOVE_LOGO = 0.85;
/** One colour, or nearly: such a picture looks like any other of its kind. */
const FEW_STEPS = 6;

/**
 * The small picture of a photo -> its fingerprint and what is wrong with it. The fingerprint (dHash) says for 8 x 8 places whether it gets lighter to the
 * right: it stays the same in another size, saved again or a little lighter. null = too plain to tell one from another.
 */
export async function photoLook(small: Buffer, sent: { width: number | null; height: number | null }): Promise<{ look: bigint | null; hints: PhotoHint[] }> {
  const { data, info } = await sharp(small).greyscale().toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
  const raw = { width: info.width, height: info.height, channels: info.channels };
  const grid = await sharp(data, { raw }).resize(9, 8, { fit: 'fill' }).toColourspace('b-w').raw().toBuffer();
  let look = 0n;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) look = (look << 1n) | ((grid[y * 9 + x] ?? 0) < (grid[y * 9 + x + 1] ?? 0) ? 1n : 0n);
  const steps = look.toString(2).split('1').length - 1;
  const top = await sharp(data, { raw }).extract({ left: 0, top: 0, width: info.width, height: Math.max(1, Math.round(info.height * ABOVE_LOGO)) }).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
  const { channels, sharpness } = await sharp(top.data, { raw: { width: top.info.width, height: top.info.height, channels: top.info.channels } }).stats();
  const dark = (channels[0]?.mean ?? 255) < DARK_BELOW;
  const hints: PhotoHint[] = [];
  if (sent.width && sent.height && Math.max(sent.width, sent.height) < SMALL_SIDE) hints.push('SMALL');
  if (dark) hints.push('DARK');
  // In the dark nothing is sharp: one word is enough.
  else if (sharpness < BLURRY_BELOW) hints.push('BLURRY');
  return { look: steps < FEW_STEPS || steps > 64 - FEW_STEPS ? null : BigInt.asIntN(64, look), hints };
}

export const videoHints = (seconds: number | null): PhotoHint[] => (seconds !== null && seconds < SHORT_SECONDS ? ['SHORT'] : []);
