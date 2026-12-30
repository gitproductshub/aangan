/** The texts in groups small enough for one request, order kept. A text longer than `letters` goes alone. */
export function inParts(html: string[], pieces: number, letters: number): string[][] {
  const parts: string[][] = [];
  let sum = 0;
  for (const piece of html) {
    const last = parts.at(-1);
    if (last && last.length < pieces && sum + piece.length <= letters) {
      last.push(piece);
      sum += piece.length;
    } else {
      parts.push([piece]);
      sum = piece.length;
    }
  }
  return parts;
}
