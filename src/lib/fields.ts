import type { Phone, PhoneLabel } from './types';

/** Arabic-Indic and Persian digits -> 0-9, and invisible direction marks removed. */
export const normalizeText = (text: string) =>
  text
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ');

export const digitsOf = (value: string) => value.replace(/\D/g, '');

/** "+20 10 1234 5678" and "010 1234 5678" are the same line written two ways. */
export function samePhone(a: string, b: string) {
  const x = digitsOf(a);
  const y = digitsOf(b);
  if (x === y) return true;
  return x.length >= 9 && y.length >= 9 && x.slice(-9) === y.slice(-9);
}

export function addPhone(phones: Phone[], phone: Phone) {
  if (!phones.some((p) => samePhone(p.number, phone.number))) phones.push(phone);
}

export const urlKey = (url: string) =>
  url
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '');

export function addUnique(list: string[], value: string, key = (v: string) => v.toLowerCase()) {
  if (value && !list.some((v) => key(v) === key(value))) list.push(value);
}

const FAX = /(?:\bfax\b|\bf\s*[:.)]|فاكس)/i;
const MOBILE = /(?:\bmob(?:ile)?\b|\bcell(?:ular|phone)?\b|\bwhats\s?app\b|\b[mc]\s*[:.)]|\bm\s*(?=\+?\d)|جوال|موبايل|محمول)/i;

export function phoneLabelFrom(prefix: string): PhoneLabel {
  if (FAX.test(prefix) || /\bf\s*$/i.test(prefix)) return 'faxWork';
  if (MOBILE.test(prefix) || /\b[mc]\s*$/i.test(prefix)) return 'mobile';
  return 'work';
}

const PARTICLES = new Set(
  'al el van von de der den bin ibn abu abou da di del la le dos du st abd abdel abdul abdal عبد أبو ابو بن ابن آل'.split(' '),
);
const PREFIX = /^(?:(?:mr|mrs|ms|miss|dr|eng|engr|prof|sir|arch|capt)\b\.?\s+|(?:د|م|أ|د\.م)(?:\s*[.\/]\s*|\s+))+/i;
const CREDENTIALS =
  /(?:\s*,\s*|\s+)(?:ph\.?\s?d|m\.?b\.?a|pmp|cpa|cfa|esq|m\.?d|b\.?sc|m\.?sc|jr|sr|ii|iii|p\.?e|cissp)\.?$/i;

export function cleanName(name: string) {
  let result = name.trim().replace(PREFIX, '');
  while (CREDENTIALS.test(result)) result = result.replace(CREDENTIALS, '');
  return result.replace(/[,;|]+$/, '').trim();
}

const titleCase = (word: string) =>
  word.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (_, sep, c) => sep + c.toUpperCase());

export function splitName(fullName: string) {
  let words = cleanName(fullName).split(/\s+/).filter(Boolean);
  // Cards often print the name in capitals; contacts read better as "Jane Doe".
  if (words.length && words.every((w) => w === w.toUpperCase())) {
    words = words.map((w) => (w.length > 1 ? titleCase(w) : w));
  }
  if (words.length < 2) return { givenName: words.join(' '), familyName: '' };
  let start = words.length - 1;
  while (start > 1 && PARTICLES.has(words[start - 1].toLowerCase())) start--;
  return { givenName: words.slice(0, start).join(' '), familyName: words.slice(start).join(' ') };
}
