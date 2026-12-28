import { addPhone, addUnique, urlKey } from './fields';
import { parseCode } from './parseCode';
import { parseText } from './parseText';
import { emptyDraft, type ContactDraft, type TextLine } from './types';

/** Fill the gaps in `primary` from `secondary`, and combine their lists. */
export function mergeDrafts(primary: ContactDraft, secondary: ContactDraft): ContactDraft {
  const merged = emptyDraft();
  // A name is one unit: never pair one source's first name with the other's last name.
  const named = primary.givenName || primary.familyName ? primary : secondary;
  merged.givenName = named.givenName;
  merged.familyName = named.familyName;
  merged.jobTitle = primary.jobTitle || secondary.jobTitle;
  merged.company = primary.company || secondary.company;
  merged.address = primary.address || secondary.address;
  merged.note = [...new Set([primary.note, secondary.note])].filter(Boolean).join('\n');
  for (const source of [primary, secondary]) {
    source.phones.forEach((p) => addPhone(merged.phones, p));
    source.emails.forEach((e) => addUnique(merged.emails, e));
    source.websites.forEach((w) => addUnique(merged.websites, w, urlKey));
  }
  return merged;
}

/** Codes are exact and text recognition is a guess, so codes win where both have a value. */
export function buildDraft(lines: TextLine[], codes: string[]): ContactDraft {
  const fromCodes = codes.map(parseCode).reduce(mergeDrafts, emptyDraft());
  return mergeDrafts(fromCodes, parseText(lines));
}
