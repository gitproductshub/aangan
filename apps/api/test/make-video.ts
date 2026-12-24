const box = (type: string, ...inside: Buffer[]) => {
  const all = Buffer.concat(inside);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(all.length + 8, 0);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, all]);
};
const numbers = (...n: number[]) => {
  const out = Buffer.alloc(n.length * 4);
  n.forEach((v, i) => out.writeUInt32BE(v, i * 4));
  return out;
};
const said = (scale: number, long: number) => numbers(0, 0, 0, scale, long, 0, 0);
export const PLACE = '+21.5222+070.4579/';

/** The bones of an MP4 as a phone writes it, with the GPS place in it. `pieces` = as a browser records it: the length stands only in the pieces. */
export function makeVideo(seconds: number, { film = true, pieces = false } = {}): Buffer {
  const place = box('udta', box('\u00a9xyz', Buffer.from(PLACE)));
  const long = pieces ? 0 : seconds * 1000;
  const track = box('trak', box('tkhd', numbers(0, 0, 0, 1, 0, long)), box('mdia', box('mdhd', said(1000, long)), box('hdlr', numbers(0, 0), Buffer.from(film ? 'vide' : 'soun'), numbers(0, 0, 0))), box('meta', Buffer.from(PLACE)));
  const film1 = Buffer.concat([box('ftyp', Buffer.from('isom'), numbers(0)), box('moov', box('mvhd', said(1000, long)), track, place)]);
  const data = box('mdat', Buffer.alloc(5000, 7));
  if (!pieces) return Buffer.concat([film1, data, box('uuid', Buffer.from(PLACE))]);
  const half = seconds * 500;
  const piece = (from: number) => box('moof', box('mfhd', numbers(0, 1)), box('traf', box('tfhd', numbers(0x020000, 1)), box('tfdt', numbers(0, from)), box('trun', numbers(0x000100, 2, half / 2, half / 2))));
  return Buffer.concat([film1, piece(0), data, piece(half), data]);
}
