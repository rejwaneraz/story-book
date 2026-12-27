# StoryNest

**Your Stories. Your World. Your Privacy.** An offline-first Bangla and English ebook reader and read-aloud app. React, TypeScript, Vite, Tailwind; no server, account or analytics.

## Setup

```bash
npm install
npx vite                # development
npx vite build          # production: a single self-contained dist/index.html
npx vite preview        # serve the build
```

Serve over **HTTPS or localhost**: encryption (Web Crypto) needs a secure context.

## Tests

```bash
npx vitest run                              # unit and integration
npx playwright install --with-deps chromium # once
npx vite build && npx playwright test       # end-to-end in a real browser
npx tsc --noEmit -p .                       # type check
```

## Using it

- **Import** TXT, PDF, DOCX, EPUB, RTF or HTML. Only extracted text (plus an EPUB cover thumbnail) is stored; the original can be deleted.
- **Sample stories**: offered on an empty Home screen (`src/assets/samples/`).
- **Private Vault**: hold the StoryNest logo for 3 seconds. Importing from inside the Vault saves to the Vault; the normal Import screen always saves to the public library and never mentions the Vault. This README documents the gesture, so do not ship it to people who should not know it.

## Structure

| Path | Role |
| --- | --- |
| `src/core/extraction` | One extractor per format, plus the import pipeline |
| `src/core/database` | `DatabaseAdapter` over Dexie, repositories, schema versions |
| `src/core/security` | Crypto primitives, Vault key management, encrypted repository |
| `src/core/tts` | Chunked read-along player |
| `src/core/backup` | Public and encrypted backup/restore |
| `src/platform/adapters` | Platform interfaces |
| `src/platform/web` | Browser implementations |
| `src/features`, `src/components` | Screens and shared UI |
| `src/app` | Composition root (`services.ts`), navigation, context |

## Security model

- A random 256-bit data key encrypts every Vault record with AES-256-GCM, a fresh IV per write, and the record's location as associated data.
- The data key is wrapped by Argon2id (64 MiB, 3 passes) of the PIN mixed with a non-extractable device key, separately by Argon2id of the recovery password, and optionally by a WebAuthn PRF secret. PBKDF2 (600,000 rounds) is used only where WebAssembly does not exist.
- PIN, password and plain key are never stored. The session key lives in memory and is dropped on lock, reload or inactivity.
- The Vault is a separate IndexedDB database (`storynest-sealed`).

**Limits of the browser version**

- No hardware-backed key storage. Someone who copies the whole browser profile can brute-force a 6-digit PIN offline; the delay after wrong attempts only protects the app's own screen.
- The hidden gesture is not a security control. Developer tools show that an encrypted database exists.
- JavaScript cannot guarantee that decrypted strings are wiped from memory.
- Malicious browser extensions, or a tampered copy of the app, can read what you read.
- "Online" speech voices may send text to a vendor. The Vault uses on-device voices unless you allow otherwise.

## Other limitations

- **Bangla voice** depends on the device; many desktop browsers have none. ±10s skip and read-along are chunk/paragraph level, not word level.
- **Background audio** may stop with the screen off.
- **OCR is not included**: scanned PDFs are rejected with a message.
- PDFs using legacy non-Unicode Bangla fonts (e.g. Bijoy), or with faulty text maps, can extract with wrong characters or vowel-sign order. PDFs needing external CMaps may fail.
- Legacy `.doc` is not supported.
- Clearing site data deletes everything. Export backups.
- Extraction other than PDF runs on the main thread, so very large files can cause brief pauses.

## Build the APK on GitHub (no Android Studio needed)

`.github/workflows/android.yml` builds an installable APK on GitHub's runners every time you push. Nothing Android-related needs to be installed on your PC — the Android project is generated freshly on the runner on every build.

1. Create an empty repository on GitHub, then push this folder:

   ```bash
   git init
   git add .
   git commit -m "StoryNest"
   git branch -M main
   git remote add origin https://github.com/<your-user>/<your-repo>.git
   git push -u origin main
   ```

2. Open the repository's **Actions** tab, choose **Build Android APK** and wait for the green tick.
3. Download the APK from the run's **Artifacts** section (`StoryNest-APK` → `StoryNest-debug.apk`) and install it on the phone (allow "install unknown apps").
4. Optional: to publish a release, push a version tag:

   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```

   The APK is attached to a new **Releases** entry, and the tag name/number become the app's version.

What the workflow does on the runner: `npm ci` → `npm run build` → `npx cap add android` → `capacitor-assets generate` (icon/splash from `resources/icon.svg`) → `scripts/configure-android.mjs` (portrait, backups off, `#101114` system bars, optional signing and version) → `npx cap sync android` → Gradle → uploads `StoryNest-debug.apk` (or `StoryNest-release.apk` when signing secrets exist).

### Optional: signed release APK

Debug APKs are signed with a throwaway key and are fine for personal use. For a release key, create one and add four repository secrets (Settings → Secrets and variables → Actions):

```bash
keytool -genkey -v -keystore release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias storynest
base64 -w0 release.jks > release.jks.b64    # Windows: certutil -encode release.jks release.b64
```

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | contents of the base64 file (one line) |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | `storynest` |
| `ANDROID_KEY_PASSWORD` | key password |

With those set, the workflow builds and attaches `StoryNest-release.apk` instead. Keep `release.jks` safe: future updates must be signed with the same key. Never commit it (`.gitignore` excludes `*.jks`).

## Android (Capacitor) conversion guide

The Android build is **not** included in the repository; the workflow above performs steps 1-4 automatically. The full steps are kept here for reference and for extending the app with native Capacitor plugins.

1. `npm install @capacitor/core @capacitor/android && npm install -D @capacitor/cli @capacitor/assets`
2. `capacitor.config.json` is ready (`com.storynest.reader`). Run `npx vite build && npx cap add android && npx cap sync`.
3. Icon and splash: export `resources/icon.svg` and `splash.svg` to `assets/icon-only.png` (1024px) and `assets/splash.png` (2732px), then `npx capacitor-assets generate --android`.
4. In `AndroidManifest.xml` set `android:screenOrientation="portrait"` on the activity and `android:allowBackup="false"`. Set status and navigation bar colours to `#101114`.
5. Add `src/platform/capacitor/` implementing `src/platform/adapters/types.ts`, and select it in `src/app/services.ts`:

| Interface | Android implementation |
| --- | --- |
| `DatabaseAdapter` | Native SQLite (`@capacitor-community/sqlite`), keeping public and sealed databases separate |
| `SecureStorageAdapter` | Android Keystore HMAC key (custom plugin) |
| `BiometricAdapter` | `BiometricPrompt` with a Keystore `CryptoObject` |
| `TextToSpeechAdapter` | Native `TextToSpeech` (`@capacitor-community/text-to-speech`), checking `bn-BD` data |
| `FilePickerAdapter`, `FileStorageAdapter`, `BackupAdapter` | Capacitor Filesystem, Share and a file picker plugin |
| `BackgroundPlaybackAdapter` | Foreground `mediaPlayback` service (custom plugin) |

The WebView has no dependable `speechSynthesis`, so native TTS is required. Screens currently import the web file, TTS and biometric adapters directly from `platform/web`; repoint those imports through one `platform/index.ts` when adding the native set. Also set `FLAG_SECURE` while the Vault is open. Existing browser data does not migrate; use backup and restore.
