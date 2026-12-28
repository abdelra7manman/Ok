import { Contact, requestPermissionsAsync } from 'expo-contacts';

import type { ContactDraft } from './types';

export type SaveResult = 'saved' | 'denied' | 'blocked';

export async function saveContact(draft: ContactDraft): Promise<SaveResult> {
  const permission = await requestPermissionsAsync();
  if (!permission.granted) return permission.canAskAgain ? 'denied' : 'blocked';

  const text = (value: string) => value.trim() || undefined;
  const filled = (values: string[]) => values.map((v) => v.trim()).filter(Boolean);

  await Contact.create({
    givenName: text(draft.givenName),
    familyName: text(draft.familyName),
    jobTitle: text(draft.jobTitle),
    company: text(draft.company),
    note: text(draft.note),
    phones: draft.phones
      .filter((p) => p.number.trim())
      .map((p) => ({ label: p.label, number: p.number.trim() })),
    emails: filled(draft.emails).map((address) => ({ label: 'work', address })),
    urlAddresses: filled(draft.websites).map((url) => ({ label: 'work', url })),
    addresses: text(draft.address) ? [{ label: 'work', street: text(draft.address) }] : [],
  });
  return 'saved';
}
