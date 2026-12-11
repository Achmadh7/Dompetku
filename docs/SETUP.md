# Setup Guide

Complete setup instructions for Dompetku development environment.

## Table of Contents

- [Prerequisites](#prerequisites)
- [Firebase Configuration](#firebase-configuration)
- [Local Development](#local-development)
- [Android Development](#android-development)
- [Environment Variables](#environment-variables)
- [Troubleshooting](#troubleshooting)

---

## Prerequisites

### Required Software

| Software | Version | Download |
| --- | --- | --- |
| Node.js | 18+ | https://nodejs.org |
| npm | 8+ | Included with Node.js |
| Git | Latest | https://git-scm.com |
| Firebase CLI | Latest | `npm install -g firebase-tools` |

### For Android Development

| Software | Version | Download |
| --- | --- | --- |
| Android Studio | Latest | https://developer.android.com/studio |
| Java JDK | 21 (Temurin) | https://adoptium.net |
| Android SDK | API 26-37 | Via Android Studio SDK Manager |

---

## Firebase Configuration

### 1. Create Firebase Project

1. Go to [Firebase Console](https://console.firebase.google.com)
2. Click **Add project**
3. Enter project name (e.g., `dompetku-dev`)
4. Enable Google Analytics (optional)
5. Click **Create project**

### 2. Enable Authentication

1. In Firebase Console, go to **Authentication**
2. Click **Get started**
3. Enable **Email/Password** provider
4. Enable **Google** provider
   - Add your email as authorized domain
   - Configure OAuth consent screen if needed

### 3. Create Firestore Database

1. Go to **Firestore Database**
2. Click **Create database**
3. Choose **Production mode** (we'll deploy rules later)
4. Select region (choose closest to your users, e.g., `asia-southeast1`)
5. Click **Enable**

### 4. Get Firebase Config

1. Go to **Project settings** (gear icon)
2. Scroll down to **Your apps**
3. Click **Web** icon (`</>`)
4. Register app with nickname (e.g., `Dompetku Web`)
5. Copy the Firebase configuration object

### 5. Configure the App

Open `src/lib/firebase.ts` and update the Firebase config:

```typescript
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};
```

### 6. Deploy Firestore Rules

```bash
# Login to Firebase CLI
firebase login

# Initialize Firebase in project (if not already)
firebase init

# Select:
# - Firestore (rules and indexes)
# - Hosting (optional)

# Deploy security rules
firebase deploy --only firestore:rules

# Deploy indexes
firebase deploy --only firestore:indexes
```

### 7. Configure Google Sign-In

#### For Web:

1. In Firebase Console > Authentication > Sign-in method > Google
2. Add authorized domains:
   - `localhost` (for development)
   - Your production domain

#### For Android:

1. Download `google-services.json` from Firebase Console
2. Place it in `android/app/` directory
3. Add SHA-1 fingerprint:
   ```bash
   # Debug keystore (for development)
   keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android
   
   # Copy SHA-1 and add to Firebase Console > Project Settings > Your apps > Android app
   ```

---

## Local Development

### 1. Clone Repository

```bash
git clone https://github.com/yourusername/dompetku.git
cd dompetku
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Start Development Server

```bash
npm run dev
```

The app will be available at `http://localhost:8080`

### 4. Available Scripts

```bash
# Development
npm run dev              # Start dev server with hot reload
npm run typecheck        # Run TypeScript type checking

# Testing
npm test                 # Run tests once
npm run test:watch       # Run tests in watch mode

# Building
npm run build            # Build for production
npm run preview          # Preview production build locally
```

---

## Android Development

### 1. Sync to Android Platform

```bash
npm run cap:sync
```

This command:
- Builds the web app
- Copies built files to Android project
- Syncs Capacitor plugins

### 2. Open in Android Studio

```bash
npx cap open android
```

Or manually open `android/` folder in Android Studio.

### 3. Build APK

#### Debug APK (Unsigned)

```bash
cd android
./gradlew assembleDebug
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk`

#### Release APK (Signed)

First, create a keystore:

```bash
keytool -genkey -v -keystore dompetku-release.keystore -alias dompetku -keyalg RSA -keysize 2048 -validity 10000
```

Create `android/key.properties`:

```properties
storePassword=YOUR_STORE_PASSWORD
keyPassword=YOUR_KEY_PASSWORD
keyAlias=dompetku
storeFile=../dompetku-release.keystore
```

Build release APK:

```bash
cd android
./gradlew assembleRelease
```

Output: `android/app/build/outputs/apk/release/app-release.apk`

### 4. Run on Device/Emulator

From Android Studio:
- Click **Run** (green play button)
- Select target device or emulator

Or via command line:

```bash
# List devices
adb devices

# Install APK
adb install -r android/app/build/outputs/apk/debug/app-debug.apk

# View logs
adb logcat | grep Capacitor
```

---

## Environment Variables

Environment variables are **optional**. The app works with hardcoded Firebase config in `src/lib/firebase.ts`.

To override configuration, create `.env` file in project root:

```bash
# Firebase Configuration (optional overrides)
VITE_FIREBASE_API_KEY=your_api_key_here
VITE_FIREBASE_AUTH_DOMAIN=your_project_id.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project_id.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id
```

**Note**: `.env` is gitignored. Never commit credentials to version control.

---

## Troubleshooting

### Firebase Authentication Not Working

**Issue**: "Firebase: Error (auth/unauthorized-domain)"

**Solution**: 
1. Go to Firebase Console > Authentication > Settings
2. Add your domain to Authorized domains (e.g., `localhost`, `127.0.0.1`)

---

### Google Sign-In Fails on Android

**Issue**: "Sign-in failed" or "Network error"

**Solution**:
1. Ensure `google-services.json` is in `android/app/`
2. Add SHA-1 fingerprint to Firebase Console
3. Rebuild the app: `npm run cap:sync`

---

### Firestore Permission Denied

**Issue**: "Missing or insufficient permissions"

**Solution**:
1. Deploy Firestore rules: `firebase deploy --only firestore:rules`
2. Check rules in `firestore.rules` - they should allow owner-only access
3. Ensure user is authenticated before accessing Firestore

---

### Android Build Fails

**Issue**: Gradle build errors

**Solution**:
1. Update Gradle wrapper: `cd android && ./gradlew wrapper --gradle-version=9.8.2`
2. Clear Gradle cache: `./gradlew clean`
3. Invalidate Android Studio caches: File > Invalidate Caches / Restart
4. Check Java version: `java -version` (should be 21)

---

### PWA Not Installing

**Issue**: Install prompt doesn't appear

**Solution**:
1. Ensure HTTPS (or localhost)
2. Check Service Worker registration in DevTools > Application > Service Workers
3. Verify `manifest.json` is valid
4. Clear browser cache and reload

---

### Offline Sync Not Working

**Issue**: Transactions not syncing when back online

**Solution**:
1. Check IndexedDB in DevTools > Application > Storage > IndexedDB
2. Look for `dompetku_outbox_v1` database
3. Ensure network is actually restored
4. Check browser console for errors

---

## Next Steps

After setup:
- Read [ARCHITECTURE.md](ARCHITECTURE.md) to understand the codebase
- Check [CHANGELOG.md](../CHANGELOG.md) for recent updates
- See [CONTRIBUTING.md](../CONTRIBUTING.md) for development guidelines (if exists)

---

## Need Help?

- 📖 Check [README.md](../README.md) for overview
- 🐛 Open an issue on GitHub
- 💬 Ask questions in Discussions
