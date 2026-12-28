export type PhoneLabel = 'mobile' | 'work' | 'faxWork';

export type Phone = { label: PhoneLabel; number: string };

/** What we know about a person, before the user confirms it. */
export type ContactDraft = {
  givenName: string;
  familyName: string;
  jobTitle: string;
  company: string;
  phones: Phone[];
  emails: string[];
  websites: string[];
  address: string;
  note: string;
};

/** One line of recognised text. `height` is the text height, when OCR supplies it. */
export type TextLine = { text: string; height?: number };

export const emptyDraft = (): ContactDraft => ({
  givenName: '',
  familyName: '',
  jobTitle: '',
  company: '',
  phones: [],
  emails: [],
  websites: [],
  address: '',
  note: '',
});

export const isEmptyDraft = (d: ContactDraft) =>
  Object.values(d).every((value) => value.length === 0);
