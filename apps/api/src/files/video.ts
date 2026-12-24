import { type FileHandle, open } from 'node:fs/promises';

/** The list of contents of a video of one minute is far smaller. */
const MOST_INDEX = 16 * 1024 * 1024;
/** Where phones write the place, the owner's name and the like. */
const PRIVATE = new Set(['udta', 'meta', 'uuid']);

interface Box {
  type: string;
  /** Start of the box and of what is in it. */
  at: number;
  inside: number;
  end: number;
}

/**
 * Checks a video (MP4 / MOV) and takes the GPS place and other hidden notes out of it, in the file itself (V5-24). The picture is
 * not touched, so this is quick also on a small server. Gives the seconds, or null when it is not a video.
 */
export async function cleanVideo(path: string): Promise<{ seconds: number } | null> {
  const file = await open(path, 'r+');
  try {
    return await clean(file, (await file.stat()).size);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  } finally {
    await file.close();
  }
}

async function clean(file: FileHandle, size: number): Promise<{ seconds: number } | null> {
  let seconds = 0;
  let film = false;
  let first = true;
  const scales = new Map<number, number>();
  for (let at = 0; at < size; ) {
    const head = Buffer.alloc(16);
    const { bytesRead } = await file.read(head, 0, 16, at);
    if (bytesRead < 8) return null;
    const box = boxAt(head, 0, at, size);
    if (first && box.type !== 'ftyp') return null;
    first = false;
    if (box.type === 'moov' || box.type === 'moof') {
      if (box.end - box.at > MOST_INDEX) return null;
      const all = Buffer.alloc(box.end - box.at);
      await file.read(all, 0, all.length, box.at);
      if (box.type === 'moov') {
        const said = readIndex(all, scales);
        film = said.film;
        seconds = Math.max(seconds, said.seconds);
      } else seconds = Math.max(seconds, readPiece(all, scales));
      for (const hidden of privateIn(all)) blank(all, hidden);
      await file.write(all, 0, all.length, box.at);
    } else if (PRIVATE.has(box.type)) {
      const empty = Buffer.alloc(Math.min(box.end - box.at, MOST_INDEX));
      if (empty.length < box.end - box.at) return null;
      head.copy(empty, 0, 0, box.inside - box.at);
      empty.write('free', 4, 'latin1');
      await file.write(empty, 0, empty.length, box.at);
    }
    at = box.end;
  }
  return film && seconds > 0 ? { seconds } : null;
}

/** The box whose head stands at `from` in `buffer`; `base` = where the buffer starts in the file. */
function boxAt(buffer: Buffer, from: number, base: number, limit: number): Box {
  let size = buffer.readUInt32BE(from);
  const type = buffer.toString('latin1', from + 4, from + 8);
  let head = 8;
  if (size === 1) {
    size = Number(buffer.readBigUInt64BE(from + 8));
    head = 16;
  }
  const at = base + from;
  // 0 = to the end of the file.
  const end = size === 0 ? limit : at + size;
  if (end > limit || end < at + head) throw new RangeError('not a video');
  return { type, at, inside: at + head, end };
}

function boxesIn(all: Buffer, parent: Pick<Box, 'inside' | 'end'>): Box[] {
  const out: Box[] = [];
  for (let at = parent.inside; at + 8 <= parent.end; ) {
    const box = boxAt(all, at, 0, parent.end);
    out.push(box);
    at = box.end;
  }
  return out;
}
const child = (all: Buffer, parent: Box | undefined, type: string) => (parent ? boxesIn(all, parent).find((b) => b.type === type) : undefined);
const whole = (all: Buffer): Box => ({ type: '', at: 0, inside: 8, end: all.length });

/** `version` 0 has 32-bit times, 1 has 64-bit ones: [time scale, duration]. */
function times(all: Buffer, box: Box | undefined): [number, number] {
  if (!box) return [0, 0];
  const long = all.readUInt8(box.inside) === 1;
  const scale = all.readUInt32BE(box.inside + (long ? 20 : 12));
  const raw = long ? Number(all.readBigUInt64BE(box.inside + 24)) : all.readUInt32BE(box.inside + 16);
  // All ones = "not known".
  return [scale, raw >= (long ? 2 ** 63 : 2 ** 32 - 1) ? 0 : raw];
}

function readIndex(all: Buffer, scales: Map<number, number>): { film: boolean; seconds: number } {
  let film = false;
  const [scale, long] = times(all, child(all, whole(all), 'mvhd'));
  let seconds = scale > 0 ? long / scale : 0;
  for (const track of boxesIn(all, whole(all)).filter((b) => b.type === 'trak')) {
    const media = child(all, track, 'mdia');
    const kind = child(all, media, 'hdlr');
    if (kind && all.toString('latin1', kind.inside + 8, kind.inside + 12) === 'vide') film = true;
    const [trackScale, trackLong] = times(all, child(all, media, 'mdhd'));
    const head = child(all, track, 'tkhd');
    if (head && trackScale > 0) {
      scales.set(all.readUInt32BE(head.inside + (all.readUInt8(head.inside) === 1 ? 20 : 12)), trackScale);
      seconds = Math.max(seconds, trackLong / trackScale);
    }
  }
  return { film, seconds };
}

/** A video that a browser recorded lies in pieces, and only the pieces say how long it is. */
function readPiece(all: Buffer, scales: Map<number, number>): number {
  let seconds = 0;
  for (const part of boxesIn(all, whole(all)).filter((b) => b.type === 'traf')) {
    const head = child(all, part, 'tfhd');
    if (!head) continue;
    const scale = scales.get(all.readUInt32BE(head.inside + 4)) ?? 0;
    const flags = all.readUInt32BE(head.inside) & 0xffffff;
    const usual = flags & 0x08 ? all.readUInt32BE(head.inside + 8 + (flags & 0x01 ? 8 : 0) + (flags & 0x02 ? 4 : 0)) : 0;
    const start = child(all, part, 'tfdt');
    let time = !start ? 0 : all.readUInt8(start.inside) === 1 ? Number(all.readBigUInt64BE(start.inside + 4)) : all.readUInt32BE(start.inside + 4);
    for (const run of boxesIn(all, part).filter((b) => b.type === 'trun')) {
      const runFlags = all.readUInt32BE(run.inside) & 0xffffff;
      const count = all.readUInt32BE(run.inside + 4);
      if (!(runFlags & 0x100)) {
        time += count * usual;
        continue;
      }
      const each = 4 * [0x100, 0x200, 0x400, 0x800].filter((f) => runFlags & f).length;
      const from = run.inside + 8 + (runFlags & 0x01 ? 4 : 0) + (runFlags & 0x04 ? 4 : 0);
      if (from + each * count > run.end) throw new RangeError('not a video');
      for (let i = 0; i < count; i++) time += all.readUInt32BE(from + i * each);
    }
    if (scale > 0) seconds = Math.max(seconds, time / scale);
  }
  return seconds;
}

function privateIn(all: Buffer): Box[] {
  const top = boxesIn(all, whole(all));
  const deeper = top.filter((b) => b.type === 'trak' || b.type === 'traf').flatMap((t) => [...boxesIn(all, t), ...boxesIn(all, t).filter((b) => b.type === 'mdia').flatMap((m) => boxesIn(all, m))]);
  return [...top, ...deeper].filter((b) => PRIVATE.has(b.type));
}
/** The same length, nothing in it: all other places in the file stay right. */
function blank(all: Buffer, box: Box): void {
  all.write('free', box.at + 4, 'latin1');
  all.fill(0, box.inside, box.end);
}
