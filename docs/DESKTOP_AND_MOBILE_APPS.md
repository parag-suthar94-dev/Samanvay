# Samanvay Desktop & Mobile Apps — Packaging & Build Guide

This guide explains how to package and distribute native **Desktop** (Windows, macOS, Linux) and **Mobile** (Android, iOS) apps backed by your Samanvay Next.js deployment.

---

## 1. Architecture Overview

| Surface | Platforms | Wrapper | Entry Route | Experience |
| :--- | :--- | :--- | :--- | :--- |
| **Web Portal** | Any Browser | Next.js App Router | `/` | Full ERP, HRMS, Stock, Payroll, Invoicing, Calendar, Loans, Vault |
| **Mobile App** | Android (APK/AAB) & iOS (IPA) | **Capacitor 7** (`apps/mobile`) | `/` | Full responsive portal with native safe-area & status bar handling |
| **Desktop Companion** | Windows (`.exe`), macOS (`.dmg`), Linux (`.AppImage`) | **Electron** (`apps/desktop`) | `/desktop-checkin` | Compact `440×700` focused daily Check-In / Check-Out utility |

### Shared Backend & Dual Auth (Cookie + Bearer JWT)
- **Web clients** authenticate via `POST /api/auth/login` and receive the standard `HttpOnly` `stock_att_session` cookie (no raw token in JSON).
- **Native Desktop & Mobile clients** can pass `clientType: "desktop"` or `clientType: "mobile"` to `POST /api/auth/login`:
  - The API still sets the `stock_att_session` cookie **and** returns `token` (signed 7-day JWT) in the JSON payload.
  - For `clientType: "desktop"`, the API returns `redirectTo: "/desktop-checkin"`.
  - Both `src/middleware.ts` and `getSessionUser()` (`src/lib/auth.ts`) accept either the `stock_att_session` cookie or an `Authorization: Bearer <token>` header on `/api/attendance/self-checkin` and all protected API routes.
- **Runtime Platform & OS Detection**: Use `src/lib/client-platform.ts` (`detectClientPlatform()`, `isNativeApp()`, `isDesktopCompanionApp()`, `getConfiguredAppOrigin()`, `detectUserOS()`, `getUserOSLabel()`) anywhere in client components (SSR-safe).

---

## 2. In-App Download Hub (`/downloads` & `/settings?tab=apps`)

Samanvay includes a built-in **Download** hub (`src/components/DownloadAppsPanel.tsx`), available to all authenticated roles via the **Download** sidebar item (**`/downloads`**) and the **Download** tab inside Settings (**`/settings?tab=apps`**):

- **Automatic OS Detection & Recommended Badge**: Calls `detectUserOS()` on the client (using `navigator.userAgentData`, `navigator.platform`, `navigator.userAgent`, and iPadOS multi-touch detection) to automatically highlight the visitor's platform — **Windows**, **macOS**, **Linux**, **Android**, or **iOS** — with a **Recommended** badge.
- **Direct Hosted Installer Links & Coming Soon State (Optional Env Vars)**: Configure any of the following optional public environment variables to turn the matching platform card into a direct **Download** button. Unlinked native app cards display a clean end-user **Coming Soon** state until their `NEXT_PUBLIC_DOWNLOAD_*_URL` variable is configured. Desktop cards and the recommended banner also include a **View Desktop App** link (`/desktop-checkin`) to preview the standalone desktop companion directly in the browser:

| Platform | Env Variable | Expected Artifact / Link |
| :--- | :--- | :--- |
| **Windows** | `NEXT_PUBLIC_DOWNLOAD_WINDOWS_URL` | Hosted `.exe` NSIS installer |
| **macOS** | `NEXT_PUBLIC_DOWNLOAD_MAC_URL` | Hosted `.dmg` universal disk image |
| **Linux** | `NEXT_PUBLIC_DOWNLOAD_LINUX_URL` | Hosted `.AppImage` executable |
| **Android** | `NEXT_PUBLIC_DOWNLOAD_ANDROID_URL` | Direct `.apk` or Google Play Store URL |
| **iOS** | `NEXT_PUBLIC_DOWNLOAD_IOS_URL` | Apple App Store or TestFlight URL |

- **Clean End-User Experience**: `/downloads` and `/settings?tab=apps` intentionally show only end-user **Download** / **Coming Soon** and **View Desktop App** controls; developer build commands for the native **Electron** desktop companion (`apps/desktop`) and **Capacitor 7** mobile apps (`apps/mobile`) live in sections 3–5 of this guide.

---

## 3. Prerequisites

1. Deploy your Samanvay Next.js backend to a reachable HTTPS origin (for example `https://portal.yourcompany.com`) or run locally on `http://localhost:3000` for testing.
2. Export `SAMANVAY_APP_URL` before running sync or packaging commands:
   ```bash
   export SAMANVAY_APP_URL="https://portal.yourcompany.com"
   ```
3. Node.js 20+ installed.

---

## 4. Building the Desktop Companion (`apps/desktop`)

The Electron wrapper opens `${SAMANVAY_APP_URL}/desktop-checkin` in a compact `440×700` single-instance window and routes external links to the user's system browser.

### Local Test Run
```bash
cd apps/desktop
npm install
SAMANVAY_APP_URL="http://localhost:3000" npm start
```

### Package Installers

> Set `SAMANVAY_APP_URL` to your production HTTPS URL before building distributable binaries.

- **Windows (`.exe` NSIS installer)**:
  ```bash
  cd apps/desktop
  npm install
  SAMANVAY_APP_URL="https://portal.yourcompany.com" npm run dist:win
  ```
  Output: `apps/desktop/dist/*.exe`

- **macOS (`.dmg` universal / arm64 + x64)**:
  ```bash
  cd apps/desktop
  npm install
  SAMANVAY_APP_URL="https://portal.yourcompany.com" npm run dist:mac
  ```
  Output: `apps/desktop/dist/*.dmg`

- **Linux (`.AppImage`)**:
  ```bash
  cd apps/desktop
  npm install
  SAMANVAY_APP_URL="https://portal.yourcompany.com" npm run dist:linux
  ```
  Output: `apps/desktop/dist/*.AppImage`

---

## 5. Building the Mobile Apps (`apps/mobile`)

The Capacitor 7 wrapper (`appId: in.samanvay.portal`, `appName: Samanvay`) loads the full Samanvay portal from `SAMANVAY_APP_URL` with native Android/iOS safe-area insets and `#0F1035` dark status bar styling.

### Initial Setup
```bash
cd apps/mobile
npm install
mkdir -p www
```

### Android (APK & Play Store AAB)

Requires **Android Studio** and JDK 17+.

```bash
cd apps/mobile
export SAMANVAY_APP_URL="https://portal.yourcompany.com"

# One-time platform initialization
npm run add:android

# Sync Capacitor config & plugins
npm run sync:android

# Option A: Open in Android Studio to sign & build interactively
npm run android

# Option B: Build Release APK via Gradle
npm run build:android
# Output: apps/mobile/android/app/build/outputs/apk/release/app-release-unsigned.apk

# Option C: Build Play Store Release AAB via Gradle
npm run bundle:android
# Output: apps/mobile/android/app/build/outputs/bundle/release/app-release.aab
```

### iOS (IPA / App Store / TestFlight)

Requires **macOS** with **Xcode 16+** and **CocoaPods** (`sudo gem install cocoapods` or `brew install cocoapods`).

```bash
cd apps/mobile
export SAMANVAY_APP_URL="https://portal.yourcompany.com"

# One-time platform initialization
npm run add:ios

# Sync Capacitor config & native iOS pods
npm run sync:ios

# Open the Xcode workspace
npm run ios
```

Inside Xcode:
1. Select the **App** target → **Signing & Capabilities** → choose your Apple Developer Team.
2. Select **Any iOS Device (arm64)** as the build destination.
3. Run **Product → Archive**, then click **Distribute App** to export an `.ipa` or upload directly to TestFlight / App Store Connect.
