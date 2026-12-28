import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { buildDraft } from './src/lib/buildDraft';
import { linesFromText } from './src/lib/parseText';
import { scanImage } from './src/lib/scanImage';
import { isEmptyDraft, type ContactDraft } from './src/lib/types';
import { CameraScreen } from './src/screens/CameraScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { ReviewScreen } from './src/screens/ReviewScreen';
import { colors } from './src/theme';
import { VoiceProvider } from './src/voice';

type Screen =
  | { name: 'home' | 'camera' | 'reading' }
  | { name: 'review'; draft: ContactDraft };

export default function App() {
  return (
    <SafeAreaProvider>
      <VoiceProvider>
        <Main />
      </VoiceProvider>
    </SafeAreaProvider>
  );
}

function Main() {
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const goHome = () => setScreen({ name: 'home' });

  const discard = () =>
    Alert.alert('Discard this contact?', 'The scanned details will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: goHome },
    ]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen.name === 'home') return false; // let Android close the app
      if (screen.name === 'camera') goHome();
      if (screen.name === 'review') discard();
      return true;
    });
    return () => subscription.remove();
  }, [screen.name]);

  const review = (draft: ContactDraft) => {
    if (isEmptyDraft(draft)) {
      goHome();
      Alert.alert('No contact details found', 'Try again with better light and the card filling the picture.');
    } else {
      setScreen({ name: 'review', draft });
    }
  };

  const readImage = async (uri: string, codes: string[] = []) => {
    setScreen({ name: 'reading' });
    try {
      review(await scanImage(uri, codes));
    } catch (error) {
      console.warn('Reading failed', error);
      goHome();
      Alert.alert('Could not read this picture', 'Please try another one.');
    }
  };

  const pickPhoto = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (!result.canceled) await readImage(result.assets[0].uri);
  };

  return (
    <>
      <StatusBar style={screen.name === 'camera' ? 'light' : 'dark'} />
      {screen.name === 'camera' ? (
        <CameraScreen onCapture={readImage} onClose={goHome} />
      ) : (
        <SafeAreaView style={styles.screen}>
          {screen.name === 'home' && (
            <HomeScreen
              onCamera={() => setScreen({ name: 'camera' })}
              onPickPhoto={pickPhoto}
              onText={(text) => review(buildDraft(linesFromText(text), []))}
            />
          )}
          {screen.name === 'reading' && (
            <View style={styles.reading}>
              <ActivityIndicator color={colors.primary} size="large" />
              <Text style={styles.readingText}>Reading the details…</Text>
            </View>
          )}
          {screen.name === 'review' && (
            <ReviewScreen initial={screen.draft} onCancel={discard} onDone={goHome} />
          )}
        </SafeAreaView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  reading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  readingText: { fontSize: 17, color: colors.text },
});
