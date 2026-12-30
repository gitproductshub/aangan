// Branding (P1 Master Control "Branding", Phase 10.12): what Super Admin may put in the place of our own name, colours and links.
import { cleanText } from './index.js';

const HOSTS = Object.freeze({
  facebook: ['facebook.com', 'www.facebook.com', 'm.facebook.com'],
  instagram: ['instagram.com', 'www.instagram.com'],
  youtube: ['youtube.com', 'www.youtube.com', 'm.youtube.com'],
  x: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'],
  linkedin: ['linkedin.com', 'www.linkedin.com', 'in.linkedin.com'],
});
export const SOCIALS = Object.freeze(Object.keys(HOSTS));
export const BRAND_PICTURES = Object.freeze(['logo', 'logoDark', 'icon', 'favicon']);
export const BRAND_LENGTH = Object.freeze({ name: 24, tagline: 70, footer: 160, title: 70, about: 170, link: 200 });
/** Our own colour; a chosen one takes its place everywhere. */
export const BRAND_COLOR = '#00bcd4';
const LANGS = ['en', 'hi', 'gu'];

/** The name in one language: short, words and simple signs only (it stands in emails, titles and file names). */
export const isBrandName = (value) => typeof value === 'string' && value === cleanText(value) && value.length >= 2 && value.length <= BRAND_LENGTH.name && /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .&'-]*$/u.test(value);
export const isBrandText = (value, most) => typeof value === 'string' && value === cleanText(value) && value.length >= 3 && value.length <= most && !/[<>{}]/.test(value);
/** The page of this company itself, never a link to somewhere else. */
export function isSocialLink(kind, value) {
  if (!Object.hasOwn(HOSTS, kind) || typeof value !== 'string' || value.length > BRAND_LENGTH.link || !/^https:\/\/[\x21-\x7e]+$/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && HOSTS[kind].includes(url.hostname) && url.port === '' && url.username === '' && url.password === '' && url.pathname.length > 1;
  } catch {
    return false;
  }
}

/** Our name in a text of ours -> the name of now, each spelling in its own letters. */
export function withBrandName(text, name) {
  if (!name) return text;
  return text
    .replace(/\bAangan\b/g, () => name.en)
    .replace(/आंगन(?![\p{L}])/gu, () => name.hi)
    .replace(/આંગ[ણન]/gu, () => name.gu);
}

// ---------- One colour -> every colour of the look (OKLCH: the same number is the same brightness to the eye) ----------
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const rgbOf = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
const hexOf = (rgb) => `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;

function lchOf(hex) {
  const [r, g, b] = rgbOf(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(a, bb), h: Math.atan2(bb, a) };
}
function linearOf({ l, c, h }) {
  const [a, b] = [c * Math.cos(h), c * Math.sin(h)];
  const [x, y, z] = [(l + 0.3963377774 * a + 0.2158037573 * b) ** 3, (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, (l - 0.0894841775 * a - 1.291485548 * b) ** 3];
  return [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
}
/** A colour that the screen cannot show loses strength, never brightness. */
function hexFrom({ l, c, h }) {
  const light = Math.min(1, Math.max(0, l));
  let strong = c;
  for (let i = 0; i < 40; i++) {
    const rgb = linearOf({ l: light, c: strong, h });
    if (rgb.every((v) => v >= -0.0005 && v <= 1.0005)) return hexOf(rgb.map((v) => toGamma(Math.max(0, v))));
    strong *= 0.93;
  }
  return hexOf(linearOf({ l: light, c: 0, h }).map((v) => toGamma(Math.max(0, v))));
}
const brightness = (hex) => {
  const [r, g, b] = rgbOf(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** How well one colour is read on the other (WCAG): 4.5 and more is good for text. */
export function contrast(one, other) {
  const [a, b] = [brightness(one), brightness(other)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
/** A colour that can be seen on white and on dark; null = good. */
export function colorProblem(value) {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/.test(value)) return 'NOT_COLOR';
  return contrast(value, '#ffffff') < 1.35 ? 'LIGHT' : null;
}

/** The colours of the look that come from our brand colour, as in design/tokens.css (a test keeps them the same). */
const FILL = { brand: '#00bcd4', accent: '#00bcd4', deep: '#00bcd4', hero: '#00bcd4', heroLine: '#00bcd4', heroA: '#26c6da', heroB: '#00b0c7', addA: '#26c6da', addB: '#00acc1', focus: '#00bcd4', tealA: '#22cfe3', tealB: '#0097a7', goA: '#19cce2', goB: '#00aec5' };
const LIGHT = {
  ink: { primary: '#00838f', trendInk: '#00838f', verifiedInk: '#00838f', link: '#00838f', linkHover: '#006064', infoInk: '#006064', faceInk: '#006e7a' },
  tint: { soft: '#e0f7fa', pill: '#b2ebf2', infoBg: '#e0f7fa', faceA: '#e3fafd', faceB: '#bfeef5', pickTint: '#f6fdfe', pickLine: '#80deea', dashSoft: '#f1fafc', chartLine: '#00a5b8', chartToday: '#e9f9fb', barLine: '#bfe6ec', barRest: '#d7f3f7' },
};
const DARK = {
  ink: { primary: '#4dd0e1', link: '#4dd0e1', linkHover: '#80deea', infoInk: '#80deea', faceInk: '#80deea' },
  tint: { pickTint: '#0f252c', faceA: '#14343b', faceB: '#0f4650', dashSoft: '#12262c', chartLine: '#26c6da' },
};
/** See-through ones: [strength, light, dark]. */
const VEIL = { glassLine: [0.6, 0.6], faceRing: [0.13, 0.16] };
const DARK_VEIL = { soft: 0.16, pill: 0.22, pickLine: 0.4, infoBg: 0.18, chartToday: 0.12, barLine: 0.38 };
/** What our own colours are, for the test that holds them against tokens.css. */
export const OWN_TOKENS = Object.freeze({ fill: FILL, light: { ...LIGHT.ink, ...LIGHT.tint }, dark: { ...DARK.ink, ...DARK.tint } });

const INK = ['#ffffff', '#101418'];
/** The darkest brand button that still stands out on a dark page. */
const DARK_LEAST = 0.56;

/** All colours of the look for one chosen colour, for Light and for Dark. Text on them is always readable (test). */
export function brandColors(color) {
  const [own, base] = [lchOf(color), lchOf(BRAND_COLOR)];
  const strength = Math.min(1.5, own.c / base.c);
  const near = (token, lift = 0) => {
    const t = lchOf(token);
    // A grey has no hue of its own that could be turned.
    return { l: t.l + lift, c: t.c * strength, h: own.c < 0.01 ? own.h : own.h + (t.h - base.h) };
  };
  /** Darker (or lighter) till it can be read on all of these. */
  const readable = (token, on, step) => {
    const at = near(token);
    let hex = hexFrom(at);
    for (let i = 0; i < 60 && on.some((back) => contrast(hex, back) < 4.6); i++) hex = hexFrom({ ...at, l: (at.l += step) });
    return hex;
  };
  const side = (dark) => {
    const lightness = dark ? Math.max(DARK_LEAST, own.l) : own.l;
    const fill = Object.fromEntries(Object.entries(FILL).map(([name, token]) => [name, token === BRAND_COLOR && lightness === own.l ? color : hexFrom(near(token, lightness - base.l))]));
    const inkOn = (back) => (contrast(INK[0], back) >= contrast(INK[1], back) ? INK[0] : INK[1]);
    // A middle tone: the two ends of a coloured area move away from the words on it.
    const heroInk = inkOn(fill.brand);
    for (const name of Object.keys(FILL)) {
      const at = lchOf(fill[name]);
      // The small squares with a white picture in them stay a little darker.
      if (name.startsWith('teal')) {
        for (let i = 0; i < 40 && contrast(fill[name], '#ffffff') < (name === 'tealA' ? 1.8 : 3); i++) fill[name] = hexFrom({ ...at, l: (at.l -= 0.01) });
        continue;
      }
      for (let i = 0; i < 30 && fill[name] !== fill.brand && contrast(fill[name], heroInk) < 4.5; i++) fill[name] = hexFrom({ ...at, l: (at.l += heroInk === INK[0] ? -0.01 : 0.01) });
    }
    const inks = { onBrand: heroInk, onPrimary: heroInk, heroInk, heroMuted: heroInk, goInk: heroInk };
    const [r, g, b] = rgbOf(fill.brand).map((v) => Math.round(v * 255));
    const veil = (share) => `rgba(${r}, ${g}, ${b}, ${share})`;
    const table = dark ? DARK : LIGHT;
    const tint = Object.fromEntries(Object.entries(table.tint).map(([name, token]) => [name, hexFrom(near(token))]));
    const on = dark ? ['#161b1f', '#1e2429', tint.faceA, tint.faceB] : ['#ffffff', '#f3f6f8', tint.soft, tint.faceA];
    const ink = Object.fromEntries(Object.entries(table.ink).map(([name, token]) => [name, readable(token, on, dark ? 0.012 : -0.012)]));
    return {
      ...fill,
      ...inks,
      ...tint,
      ...ink,
      ...Object.fromEntries(Object.entries(VEIL).map(([name, shares]) => [name, veil(shares[dark ? 1 : 0])])),
      ...(dark ? Object.fromEntries(Object.entries(DARK_VEIL).map(([name, share]) => [name, veil(share)])) : {}),
      shadowBrand: `0 8px 18px ${veil(0.3)}`,
      shadowTeal: `0 8px 16px -8px ${veil(0.7)}`,
    };
  };
  const [light, dark] = [side(false), side(true)];
  // "Verified" on a photo stands on white in both.
  return { light, dark: { ...dark, trendInk: light.trendInk, verifiedInk: light.verifiedInk } };
}

/** What may be published; null = good, otherwise what is wrong. */
export function brandProblem(brand) {
  const three = (value, good) => value === null || (typeof value === 'object' && LANGS.every((l) => good(value[l])));
  if (!three(brand.name, isBrandName)) return 'name';
  if (!three(brand.tagline, (v) => isBrandText(v, BRAND_LENGTH.tagline))) return 'tagline';
  if (!three(brand.footer, (v) => isBrandText(v, BRAND_LENGTH.footer))) return 'footer';
  if (!three(brand.title, (v) => isBrandText(v, BRAND_LENGTH.title))) return 'title';
  if (!three(brand.about, (v) => isBrandText(v, BRAND_LENGTH.about))) return 'about';
  if (brand.color !== null && colorProblem(brand.color)) return 'color';
  return SOCIALS.every((kind) => brand.social[kind] === null || isSocialLink(kind, brand.social[kind])) ? null : 'social';
}

/** The same words (one text, or a whole table of them) with the name of now in the place of ours. */
export function renamed(words, name) {
  if (!name) return words;
  if (typeof words === 'string') return withBrandName(words, name);
  if (typeof words !== 'object' || words === null) return words;
  if (Array.isArray(words)) return words.map((w) => renamed(w, name));
  return Object.fromEntries(Object.entries(words).map(([key, value]) => [key, renamed(value, name)]));
}
