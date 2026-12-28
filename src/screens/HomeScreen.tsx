import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Button } from '../components';
import { colors } from '../theme';
import { useVoice, useVoiceCommand } from '../voice';

type Props = {
  onCamera: () => void;
  onPickPhoto: () => void;
  onText: (text: string) => void;
};

export function HomeScreen({ onCamera, onPickPhoto, onText }: Props) {
  const [text, setText] = useState('');
  const voice = useVoice();
  useVoiceCommand('scan', onCamera);

  const paste = async () => {
    const copied = await Clipboard.getStringAsync();
    if (copied) setText(copied);
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>Card Scan</Text>
      <Text style={styles.subtitle}>
        Turn a business card or an email signature into a contact. You check the details before
        anything is saved.
      </Text>

      <Button label="Scan with camera" onPress={onCamera} />
      <Button label="Choose a photo or screenshot" onPress={onPickPhoto} secondary />

      <View style={styles.voice}>
        <View style={styles.voiceText}>
          <Text style={styles.heading}>Voice commands</Text>
          <Text style={styles.hint}>
            {voice.enabled
              ? 'Listening while the app is open. Say “scan contact”, then “scan” to take the photo, then “save contact”.'
              : 'Say “scan contact” and “save contact” instead of tapping. Uses your phone’s speech service, which may send audio to its provider.'}
          </Text>
        </View>
        <Switch accessibilityLabel="Voice commands" onValueChange={voice.setEnabled} value={voice.enabled} />
      </View>

      <View style={styles.panel}>
        <Text style={styles.heading}>Email signature as text</Text>
        <TextInput
          accessibilityLabel="Email signature text"
          multiline
          onChangeText={setText}
          placeholder="Copy the signature from the email, then paste it here"
          placeholderTextColor={colors.muted}
          style={styles.input}
          textAlignVertical="top"
          value={text}
        />
        {text.trim() ? (
          <Button label="Read signature" onPress={() => onText(text)} />
        ) : (
          <Button label="Paste" onPress={paste} secondary />
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 14 },
  title: { fontSize: 32, fontWeight: '700', color: colors.text, marginTop: 16 },
  subtitle: { fontSize: 16, lineHeight: 23, color: colors.muted, marginBottom: 10 },
  voice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 10,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  voiceText: { flex: 1, gap: 4 },
  hint: { fontSize: 14, lineHeight: 20, color: colors.muted },
  panel: { marginTop: 14, gap: 12 },
  heading: { fontSize: 17, fontWeight: '600', color: colors.text },
  input: {
    minHeight: 130,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 16,
    padding: 14,
  },
});
