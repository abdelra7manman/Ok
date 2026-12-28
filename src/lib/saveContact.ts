import { Contact, requestPermissionsAsync } from 'expo-contacts';
import { Platform } from 'react-native';

import type { ContactDraft } from './types';

/** Apple lets an app write contact notes only after granting it a special entitlement. */
export const CAN_SAVE_NOTES = Platform.OS === 'android';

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
    note: CAN_SAVE_NOTES ? text(draft.note) : undefined,
    phones: draft.phones
      .filter((p) => p.number.trim())
      .map((p) => ({ label: p.label, number: p.number.trim() })),
    emails: filled(draft.emails).map((address) => ({ label: 'work', address })),
    urlAddresses: filled(draft.websites).map((url) => ({ label: 'work', url })),
    addresses: text(draft.address) ? [{ label: 'work', street: text(draft.address) }] : [],
  });
  return 'saved';
}
