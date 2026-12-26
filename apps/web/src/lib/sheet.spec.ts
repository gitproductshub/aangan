import { describe, expect, it } from 'vitest';
import { bookOf, mobileIn, peopleIn, peopleOf, peopleOfCards, rowsOfText } from './sheet';

describe('contacts out of a file, and his data into Excel (P4, Phase 5.5)', () => {
  it('finds a mobile number however it is written', () => {
    for (const text of ['9825011111', '+91 98250 11111', '098250-11111', '0091 9825011111', '0285 2650000 / 98250 11111']) expect(mobileIn(text), text).toBe('9825011111');
    for (const text of ['', '0285 2650000', '12345', 'Ramesh']) expect(mobileIn(text), text).toBeNull();
  });

  it('reads CSV with commas, semicolons, quotes and line breaks in a cell', () => {
    expect(rowsOfText('a,"b, ""c"""\r\n1,2')).toEqual([['a', 'b, "c"'], ['1', '2']]);
    expect(rowsOfText('\uFEFFName;Number\nMeena;98')).toEqual([['Name', 'Number'], ['Meena', '98']]);
  });

  it('knows the column of the names and of the numbers by itself', () => {
    expect(peopleOf([['No', 'Naam', 'Mobile'], ['1', 'Meena Joshi', '98250 11111'], ['2', 'Raju', ''], ['', '', '']])).toEqual([{ name: 'Meena Joshi', phone: '9825011111' }, { name: 'Raju', phone: null }]);
    expect(peopleOf([['9825011111', 'Meena'], ['9825022222', 'Raju']])).toEqual([{ name: 'Meena', phone: '9825011111' }, { name: 'Raju', phone: '9825022222' }]);
    // Google contacts.
    expect(peopleOf([['First Name', 'Last Name', 'Phone 1 - Value'], ['Meena', 'Joshi', '+91 98250 11111'], ['', '', '9825022222']])).toEqual([{ name: 'Meena Joshi', phone: '9825011111' }, { name: '9825022222', phone: '9825022222' }]);
  });

  it('reads the contact file of a phone, also Hindi in the old way of writing', () => {
    const cards = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:Meena Joshi', 'item1.TEL;TYPE=CELL:+91 98250 11111', 'TEL:0285 2650000', 'END:VCARD', 'BEGIN:VCARD', 'VERSION:2.1', 'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:;=E0=A4=B0=E0=A4=BE=E0=A4=9C=E0=A5=\n=82;;;', 'TEL;CELL:09825022222', 'END:VCARD', 'BEGIN:VCARD', 'N:Patel;Raju;;;', 'END:VCARD'].join('\r\n');
    expect(peopleOfCards(cards)).toEqual([{ name: 'Meena Joshi', phone: '9825011111' }, { name: 'राजू', phone: '9825022222' }, { name: 'Raju Patel', phone: null }]);
  });

  it('writes an Excel file that it can read again; a formula in a name stays words', async () => {
    const book = await bookOf([{ name: 'Contacts', rows: [['Name', 'Number'], ['=1+1 & "Sons" <b>', 9825011111], ['ગુજરાતી', '9825022222']] }, { name: 'Notes', rows: [['x']] }]);
    expect(await peopleIn(book)).toEqual([{ name: '=1+1 & "Sons" <b>', phone: '9825011111' }, { name: 'ગુજરાતી', phone: '9825022222' }]);
  });

  it('says that it cannot read what is no such file', async () => {
    expect(await peopleIn(new Blob([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])]))).toBeNull();
    expect(await peopleIn(new Blob([new Uint8Array([0x50, 0x4b, 1, 2, 3])]))).toBeNull();
  });
});
