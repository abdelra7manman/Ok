import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '../components';
import { BARCODE_TYPES, codeContent } from '../lib/scanImage';
import { colors } from '../theme';
import { useVoiceCommand } from '../voice';

/** A code counts as part of the photo only if the camera saw it this recently. */
const CODE_LIFETIME_MS = 1500;

type Props = {
  onCapture: (uri: string, codes: string[]) => void;
  onClose: () => void;
};

export function CameraScreen({ onCapture, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const seen = useRef(new Map<string, number>());
  const [codeVisible, setCodeVisible] = useState(false);
  const [torch, setTorch] = useState(false);
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);

  const recentCodes = () => {
    const oldest = Date.now() - CODE_LIFETIME_MS;
    return [...seen.current].filter(([, time]) => time >= oldest).map(([code]) => code);
  };

  useEffect(() => {
    const timer = setInterval(() => setCodeVisible(recentCodes().length > 0), 400);
    return () => clearInterval(timer);
  }, []);

  const capture = async () => {
    if (!camera.current || !ready || capturing) return;
    setCapturing(true);
    const codes = recentCodes();
    try {
      const photo = await camera.current.takePictureAsync({ quality: 1 });
      onCapture(photo.uri, codes);
    } catch (error) {
      console.warn('Capture failed', error);
      Alert.alert('Could not take the photo', 'Please try again.');
      setCapturing(false);
    }
  };
  useVoiceCommand('scan', capture);

  if (!permission) return <View style={styles.screen} />;

  if (!permission.granted) {
    return (
      <View style={styles.permission}>
        <Text style={styles.permissionText}>Card Scan needs the camera to photograph cards.</Text>
        {permission.canAskAgain ? (
          <Button label="Allow camera" onPress={requestPermission} />
        ) : (
          <Button label="Open settings" onPress={() => Linking.openSettings()} />
        )}
        <Button label="Back" onPress={onClose} secondary />
      </View>
    );
  }

  const onCode = (code: BarcodeScanningResult) => {
    const content = codeContent(code);
    if (content) seen.current.set(content, Date.now());
  };

  return (
    <View style={styles.screen}>
      <CameraView
        ref={camera}
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
        onBarcodeScanned={onCode}
        onCameraReady={() => setReady(true)}
      />
      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.chip}>
          <Text style={styles.chipText}>Close</Text>
        </Pressable>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: torch }}
          onPress={() => setTorch(!torch)}
          style={styles.chip}
        >
          <Text style={styles.chipText}>{torch ? 'Light on' : 'Light off'}</Text>
        </Pressable>
      </View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={[styles.chip, styles.chipText]}>
          {codeVisible ? 'Code found. Take the photo.' : 'Fill the screen with the card, then take the photo'}
        </Text>
        <Pressable
          accessibilityLabel="Take photo"
          accessibilityRole="button"
          disabled={!ready || capturing}
          onPress={capture}
          style={[styles.shutter, (!ready || capturing) && styles.shutterOff]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  permission: { flex: 1, justifyContent: 'center', gap: 14, padding: 24 },
  permissionText: { fontSize: 18, textAlign: 'center', color: colors.text, marginBottom: 8 },
  top: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16 },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center', gap: 20 },
  chip: {
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 24,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 13,
  },
  chipText: { color: '#FFFFFF', fontSize: 15 },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 5,
    borderColor: 'rgba(0,0,0,0.35)',
    backgroundColor: '#FFFFFF',
  },
  shutterOff: { opacity: 0.4 },
});
