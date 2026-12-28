# Card Scan

An Android app that turns a business card or an email signature into a phone contact.

1. **Scan** a card with the camera, choose a photo or screenshot, or paste a signature as text.
2. The app fills in name, job title, company, phones, emails, websites and address. It also reads QR codes and barcodes, including vCard and MECARD contact codes.
3. **Check and edit** the details, then confirm. Nothing is saved to contacts before that.

Pictures are read on the phone and are not uploaded.

## Voice commands

Off until switched on from the home screen. It listens only while the app is open.

| Say | What happens |
| --- | --- |
| "scan contact" / "سكان كونتاكت" / "امسح الكارت" | Opens the camera; said again, takes the photo |
| "save contact" / "سيف كونتاكت" / "احفظ" | Asks for confirmation, which is a tap |

It listens in Arabic when the phone's language is Arabic, otherwise in English. The phone's own speech service does the listening and may send audio to its provider.

## Known limits

- Camera and photo text recognition reads Latin letters only. ML Kit has no Arabic text recognition. Pasted Arabic text and Arabic contact codes do work.
- Which line is the name, title or company is worked out by rules, so it can be wrong on unusual layouts.

## Development

Needs Node 22, JDK 17 or newer and the Android SDK. The app uses native modules, so it does not run in Expo Go.

```sh
npm install
npm run android   # build and run on a connected phone or emulator
npm test
npm run typecheck
```

To build an APK to install by hand:

```sh
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
# android/app/build/outputs/apk/release/app-release.apk
```

That APK is signed with the debug key. Publishing on Google Play needs your own key.
