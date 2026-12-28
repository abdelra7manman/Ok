import { useRef, useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type TextInputProps,
} from 'react-native';

import { Button } from '../components';
import { CAN_SAVE_NOTES, saveContact } from '../lib/saveContact';
import type { ContactDraft, PhoneLabel } from '../lib/types';
import { colors } from '../theme';
import { useVoiceCommand } from '../voice';

const PHONE_LABELS: Record<PhoneLabel, string> = { mobile: 'Mobile', work: 'Work', faxWork: 'Fax' };
const NEXT_LABEL: Record<PhoneLabel, PhoneLabel> = { mobile: 'work', work: 'faxWork', faxWork: 'mobile' };

type Props = {
  initial: ContactDraft;
  onDone: () => void;
  onCancel: () => void;
};

export function ReviewScreen({ initial, onDone, onCancel }: Props) {
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const asking = useRef(false);
  const set = (change: Partial<ContactDraft>) => setDraft((d) => ({ ...d, ...change }));

  const name = [draft.givenName, draft.familyName].map((s) => s.trim()).filter(Boolean).join(' ');
  const who =
    name ||
    draft.company.trim() ||
    draft.phones.find((p) => p.number.trim())?.number ||
    draft.emails.find((e) => e.trim());

  const save = async () => {
    setSaving(true);
    try {
      const result = await saveContact(draft);
      if (result === 'saved') {
        Alert.alert('Contact saved', `${who} is now in your contacts.`);
        onDone();
        return;
      }
      Alert.alert(
        'Contacts access is off',
        'Card Scan needs access to your contacts to save this one.',
        result === 'blocked'
          ? [{ text: 'Cancel' }, { text: 'Open settings', onPress: () => Linking.openSettings() }]
          : undefined,
      );
    } catch (error) {
      console.warn('Saving failed', error);
      Alert.alert('Contact not saved', 'Something went wrong. Your details are still here, so you can try again.');
    }
    setSaving(false);
  };

  const confirm = () => {
    if (saving || asking.current) return; // a repeated voice command must not stack dialogs
    if (!who) {
      Alert.alert('Nothing to save yet', 'Add a name, company, phone or email first.');
      return;
    }
    const answer = (then?: () => void) => () => {
      asking.current = false;
      then?.();
    };
    asking.current = true;
    Alert.alert('Save to contacts?', `${who} will be added to your phone's contacts.`, [
      { text: 'Cancel', style: 'cancel', onPress: answer() },
      { text: 'Save', onPress: answer(save) },
    ]);
  };

  useVoiceCommand('save', confirm);

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Check the details</Text>

        <Field label="First name" value={draft.givenName} onChangeText={(givenName) => set({ givenName })} autoCapitalize="words" />
        <Field label="Last name" value={draft.familyName} onChangeText={(familyName) => set({ familyName })} autoCapitalize="words" />
        <Button
          label="Swap first and last name"
          onPress={() => set({ givenName: draft.familyName, familyName: draft.givenName })}
          secondary
        />
        <Field label="Job title" value={draft.jobTitle} onChangeText={(jobTitle) => set({ jobTitle })} />
        <Field label="Company" value={draft.company} onChangeText={(company) => set({ company })} />

        <Text style={styles.label}>Phone numbers</Text>
        {draft.phones.map((phone, i) => {
          const update = (change: Partial<typeof phone>) =>
            set({ phones: draft.phones.map((p, j) => (j === i ? { ...p, ...change } : p)) });
          return (
            <View key={i} style={styles.row}>
              <Pressable
                accessibilityHint="Changes the type of number"
                accessibilityRole="button"
                onPress={() => update({ label: NEXT_LABEL[phone.label] })}
                style={styles.type}
              >
                <Text style={styles.typeText}>{PHONE_LABELS[phone.label]}</Text>
              </Pressable>
              <TextInput
                accessibilityLabel={`Phone ${i + 1}`}
                keyboardType="phone-pad"
                onChangeText={(number) => update({ number })}
                style={[styles.input, styles.grow]}
                value={phone.number}
              />
              <Remove what={`phone ${i + 1}`} onPress={() => set({ phones: draft.phones.filter((_, j) => j !== i) })} />
            </View>
          );
        })}
        <Add label="Add phone" onPress={() => set({ phones: [...draft.phones, { label: 'mobile', number: '' }] })} />

        <ListField label="Email" values={draft.emails} onChange={(emails) => set({ emails })} keyboardType="email-address" />
        <ListField label="Website" values={draft.websites} onChange={(websites) => set({ websites })} keyboardType="url" />
        <Field label="Address" value={draft.address} onChangeText={(address) => set({ address })} multiline />
        <Field label={CAN_SAVE_NOTES ? 'Notes' : 'Notes (not saved on iPhone)'} value={draft.note} onChangeText={(note) => set({ note })} multiline />
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.grow}>
          <Button label="Discard" onPress={onCancel} secondary disabled={saving} />
        </View>
        <View style={styles.grow}>
          <Button label={saving ? 'Saving…' : 'Save contact'} onPress={confirm} disabled={saving} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function Field({ label, ...input }: { label: string } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} style={styles.input} {...input} />
    </View>
  );
}

type ListFieldProps = {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  keyboardType: TextInputProps['keyboardType'];
};

function ListField({ label, values, onChange, keyboardType }: ListFieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {values.map((value, i) => (
        <View key={i} style={styles.row}>
          <TextInput
            accessibilityLabel={`${label} ${i + 1}`}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType={keyboardType}
            onChangeText={(text) => onChange(values.map((v, j) => (j === i ? text : v)))}
            style={[styles.input, styles.grow]}
            value={value}
          />
          <Remove what={`${label.toLowerCase()} ${i + 1}`} onPress={() => onChange(values.filter((_, j) => j !== i))} />
        </View>
      ))}
      <Add label={`Add ${label.toLowerCase()}`} onPress={() => onChange([...values, ''])} />
    </View>
  );
}

const Add = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" onPress={onPress} style={styles.link}>
    <Text style={styles.addText}>{label}</Text>
  </Pressable>
);

const Remove = ({ what, onPress }: { what: string; onPress: () => void }) => (
  <Pressable accessibilityLabel={`Remove ${what}`} accessibilityRole="button" onPress={onPress} style={styles.link}>
    <Text style={styles.removeText}>Remove</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, gap: 14 },
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600', color: colors.muted },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1 },
  type: {
    minHeight: 50,
    minWidth: 76,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E3EDFA',
  },
  typeText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  link: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  addText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  removeText: { color: colors.danger, fontSize: 14 },
  footer: {
    flexDirection: 'row',
    gap: 12,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
});
