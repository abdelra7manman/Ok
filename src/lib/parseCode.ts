import { addPhone, addUnique, normalizeText, splitName, urlKey } from './fields';
import { emptyDraft, type ContactDraft, type PhoneLabel } from './types';

const unescape = (v: string) =>
  v.replace(/\\n/gi, '\n').replace(/\\([\\,;:"])/g, '$1').trim();

/** Split on a separator that is not backslash-escaped. */
function splitEscaped(value: string, separator: string) {
  const parts: string[] = [];
  let current = '';
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '\\' && i + 1 < value.length) current += value[i] + value[++i];
    else if (value[i] === separator) {
      parts.push(current);
      current = '';
    } else current += value[i];
  }
  return [...parts, current];
}

function decodeQuotedPrintable(value: string) {
  // Escape real percent signs first, so that "=C3=A9" can go through decodeURIComponent.
  const encoded = value.replace(/%/g, '%25').replace(/=([0-9A-F]{2})/gi, '%$1');
  try {
    return decodeURIComponent(encoded);
  } catch {
    return value;
  }
}

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

const joinAddress = (value: string) =>
  splitEscaped(value, ';').map((p) => unescape(p).replace(/\n/g, ', ')).filter(Boolean).join(', ');

function parseVCard(data: string): ContactDraft {
  const draft = emptyDraft();
  let formattedName = '';
  const text = data
    .replace(/\r\n?/g, '\n')
    .replace(/=\n/g, '') // quoted-printable soft break
    .replace(/\n[ \t]/g, ''); // folded line

  for (const line of text.split('\n')) {
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const [rawKey, ...params] = line.slice(0, colon).toUpperCase().split(';');
    const key = rawKey.replace(/^.*\./, ''); // "item1.TEL"
    const type = params.join(';');
    let value = line.slice(colon + 1);
    if (type.includes('QUOTED-PRINTABLE')) value = decodeQuotedPrintable(value);

    switch (key) {
      case 'N': {
        const [family = '', given = '', middle = ''] = splitEscaped(value, ';').map(unescape);
        draft.familyName = family;
        draft.givenName = [given, middle].filter(Boolean).join(' ');
        break;
      }
      case 'FN':
        formattedName = unescape(value);
        break;
      case 'ORG':
        draft.company = unescape(splitEscaped(value, ';')[0]);
        break;
      case 'TITLE':
        draft.jobTitle = unescape(value);
        break;
      case 'TEL': {
        const label: PhoneLabel = /FAX/.test(type) ? 'faxWork' : /CELL|MOBILE/.test(type) ? 'mobile' : 'work';
        const number = unescape(value).replace(/^tel:/i, '');
        if (number) addPhone(draft.phones, { label, number });
        break;
      }
      case 'EMAIL':
        addUnique(draft.emails, unescape(value).replace(/^mailto:/i, ''));
        break;
      case 'URL':
        addUnique(draft.websites, unescape(value), urlKey);
        break;
      case 'ADR':
        draft.address ||= joinAddress(value);
        break;
      case 'NOTE':
        draft.note = unescape(value);
        break;
    }
  }
  if (!draft.givenName && !draft.familyName) Object.assign(draft, splitName(formattedName));
  return draft;
}

function parseMeCard(data: string): ContactDraft {
  const draft = emptyDraft();
  for (const field of splitEscaped(data.slice('MECARD:'.length), ';')) {
    const colon = field.indexOf(':');
    if (colon < 0) continue;
    const value = field.slice(colon + 1);
    switch (field.slice(0, colon).trim().toUpperCase()) {
      case 'N': {
        const [family, given] = splitEscaped(value, ',').map(unescape);
        if (given) Object.assign(draft, { givenName: given, familyName: family });
        else Object.assign(draft, splitName(family));
        break;
      }
      case 'ORG':
        draft.company = unescape(value);
        break;
      case 'TITLE':
        draft.jobTitle = unescape(value);
        break;
      case 'TEL':
        if (value) addPhone(draft.phones, { label: 'mobile', number: unescape(value) });
        break;
      case 'EMAIL':
        addUnique(draft.emails, unescape(value));
        break;
      case 'URL':
        addUnique(draft.websites, unescape(value), urlKey);
        break;
      case 'ADR':
        draft.address = unescape(value);
        break;
      case 'NOTE':
        draft.note = unescape(value);
        break;
    }
  }
  return draft;
}

/** Turn the contents of a QR code or barcode into contact details. */
export function parseCode(raw: string): ContactDraft {
  const data = normalizeText(raw).trim();
  if (/^BEGIN:VCARD/i.test(data)) return parseVCard(data);
  if (/^MECARD:/i.test(data)) return parseMeCard(data);

  const draft = emptyDraft();
  const scheme = data.match(/^(mailto|tel|sms|smsto):([^?;:]+)/i);
  const whatsapp = data.match(/^https?:\/\/(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?phone=)\+?(\d{7,15})/i);
  if (scheme) {
    const value = safeDecode(scheme[2]);
    if (scheme[1].toLowerCase() === 'mailto') draft.emails.push(value);
    else draft.phones.push({ label: 'mobile', number: value });
  } else if (whatsapp) {
    draft.phones.push({ label: 'mobile', number: `+${whatsapp[1]}` });
  } else if (/^https?:\/\/\S+$/i.test(data)) {
    draft.websites.push(data);
  } else if (/^www\.\S+$/i.test(data)) {
    draft.websites.push(data);
  } else {
    draft.note = data;
  }
  return draft;
}
