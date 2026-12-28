import AsyncStorage from '@react-native-async-storage/async-storage';
import { ExpoSpeechRecognitionModule as Speech, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState, Platform } from 'react-native';

import { matchCommand, type VoiceCommand } from './lib/voiceCommands';

const STORAGE_KEY = 'voice-commands';
const RESTART_MS = 700;
const MAX_FAILURES = 5;

type Listener = { command: VoiceCommand; run: () => void };
type Voice = {
  enabled: boolean;
  setEnabled: (on: boolean) => void;
  listeners: Set<Listener>;
};

const VoiceContext = createContext<Voice | null>(null);

export function useVoice() {
  const voice = useContext(VoiceContext);
  if (!voice) throw new Error('useVoice needs a VoiceProvider');
  return voice;
}

/** Run `handler` when the command is spoken while this component is on screen. */
export function useVoiceCommand(command: VoiceCommand, handler: () => void) {
  const { listeners } = useVoice();
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    const listener = { command, run: () => latest.current() };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [command, listeners]);
}

function startListening() {
  const arabic = Intl.DateTimeFormat().resolvedOptions().locale.startsWith('ar');
  Speech.start({
    lang: arabic ? 'ar-EG' : 'en-US',
    // iOS gives a final result only once a session ends, so there each command is its own session.
    continuous: Platform.OS === 'android',
    interimResults: false,
    maxAlternatives: 3,
    contextualStrings: arabic
      ? ['سكان كونتاكت', 'سيف كونتاكت', 'امسح الكارت', 'احفظ']
      : ['scan contact', 'save contact'],
  });
}

export function VoiceProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabledState] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [listeners] = useState(() => new Set<Listener>());
  const wanted = useRef(false);
  const failures = useRef(0);
  const restart = useRef<ReturnType<typeof setTimeout>>(undefined);

  const turnOff = () => {
    setEnabledState(false);
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  };

  const setEnabled = async (on: boolean) => {
    if (!on) return turnOff();
    if (!Speech.isRecognitionAvailable()) {
      Alert.alert('Voice is not available', 'This phone has no speech service available right now.');
      return;
    }
    const permission = await Speech.requestPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Microphone is off', 'Allow the microphone for Card Scan in your phone settings to use voice commands.');
      return;
    }
    setEnabledState(true);
    AsyncStorage.setItem(STORAGE_KEY, 'on').catch(() => {});
  };

  // Remember the choice, but only if the microphone is still allowed.
  useEffect(() => {
    (async () => {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved === 'on' && (await Speech.getPermissionsAsync()).granted) setEnabledState(true);
    })().catch(() => {});
    const subscription = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);

  // Listen only while switched on and in the foreground.
  useEffect(() => {
    if (!enabled || !active) return;
    wanted.current = true;
    failures.current = 0;
    startListening();
    return () => {
      wanted.current = false;
      clearTimeout(restart.current);
      Speech.abort();
    };
  }, [enabled, active]);

  useSpeechRecognitionEvent('result', ({ isFinal, results }) => {
    if (!isFinal || !wanted.current) return;
    failures.current = 0;
    const command = results.map((r) => matchCommand(r.transcript)).find(Boolean);
    [...listeners].filter((l) => l.command === command).forEach((l) => l.run());
  });

  useSpeechRecognitionEvent('error', ({ error }) => {
    if (!wanted.current || error === 'no-speech' || error === 'speech-timeout' || error === 'aborted') return;
    const permanent = ['not-allowed', 'service-not-allowed', 'language-not-supported'].includes(error);
    if (permanent || ++failures.current >= MAX_FAILURES) {
      turnOff();
      Alert.alert('Voice commands stopped', 'The speech service is not responding. You can keep using the buttons.');
    }
  });

  // A session ends after a silence, or after each phrase on iOS, so start the next one.
  useSpeechRecognitionEvent('end', () => {
    clearTimeout(restart.current);
    restart.current = setTimeout(() => {
      if (wanted.current) startListening();
    }, RESTART_MS);
  });

  return <VoiceContext value={{ enabled, setEnabled, listeners }}>{children}</VoiceContext>;
}
