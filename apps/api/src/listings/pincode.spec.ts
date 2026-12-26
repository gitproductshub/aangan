import { describe, expect, it } from 'vitest';
import { pincodeIn } from '@aangan/validation';
import { placeWords } from './pincode.js';

describe('pincode out of an address', () => {
  it.each([
    ['Block 7, Shanti Flats, Junagadh 362001', '362001'],
    ['Junagadh - 362 001.', '362001'],
    ['જૂનાગઢ ૩૬૨૦૦૧', '362001'],
    ['जूनागढ़ ३६२००१', '362001'],
    ['Call 9825012345, survey 1234567', ''],
    ['Plot 012345', ''],
    ['', ''],
  ])('%s', (text, code) => expect(pincodeIn(text)).toBe(code));

  it('what is typed into the search: words and a pincode', () => {
    expect(placeWords(' Zanzarda,Junagadh  362 001 ')).toEqual(['Zanzarda', 'Junagadh', '362001']);
    expect(placeWords('a b c d e f g')).toHaveLength(5);
    expect(placeWords('')).toEqual([]);
  });
});
