# All Email Manager — Android Build, OAuth, Push & Deployment Guide

## 1. Compatibility & APK / AAB Targets
- **Minimum Android Version**: `minSdk = 26` (Android 8.0 Oreo — covers Notification Channels, Background Execution Limits, WorkManager, and Android Keystore AES-GCM hardware-backed keys).
- **Target / Compile SDK**: `35` (Android 15).
- **CPU Architectures**: `arm64-v8a` and `armeabi-v7a` (configured in `app/build.gradle.kts` `ndk.abiFilters`).

## 2. Building APK & App Bundle (AAB)
Open `/android-app` in Android Studio Ladybug+ (or run Gradle CLI with JDK 17+):
1. **Debug APK** (for testing across physical Android devices):
   ```bash
   ./gradlew assembleDebug
   # Output: app/build/outputs/apk/debug/app-debug.apk
   ```
2. **Signed Release APK** (configure `signingConfigs.release` with your keystore):
   ```bash
   ./gradlew assembleRelease
   # Output: app/build/outputs/apk/release/app-release.apk
   ```
3. **Play Store Android App Bundle (.aab)**:
   ```bash
   ./gradlew bundleRelease
   # Output: app/build/outputs/bundle/release/app-release.aab
   ```

## 3. External Configurations Required for Full Production
1. **Google Gmail (OAuth 2.0 + Real-Time Pub/Sub Watch)**:
   - Create an Android OAuth Client ID in Google Cloud Console with package `com.allemailmanager` and your SHA-1 signing certificate.
   - Enable **Gmail API** and **Cloud Pub/Sub API**.
   - Create a Pub/Sub topic `projects/<PROJECT_ID>/topics/gmail-notifications` and grant `gmail-api-push@system.gserviceaccount.com` the `Pub/Sub Publisher` role.
   - Call `users.watch` from your backend and renew every 6 days; process `historyId` deltas via `users.history.list` and push FCM data payloads to the Android device.
2. **Microsoft Outlook / Hotmail (Microsoft Graph + Change Notifications)**:
   - Register an app in Microsoft Entra ID (`https://entra.microsoft.com`), add redirect URIs:
     - Web Backend: `<APP_URL>/auth/microsoft/callback`
     - Android AppAuth: `msauth://com.allemailmanager/<URL_ENCODED_SIGNATURE_HASH>`
   - Grant Delegated Permissions: `User.Read`, `Mail.Read`, `offline_access`.
   - Create Microsoft Graph subscriptions on `/me/mailFolders('Inbox')/messages` with renewal before expiration.
3. **Firebase Cloud Messaging (FCM)**:
   - Add your Android app to Firebase Console, download `google-services.json` into `android-app/app/google-services.json`, and ensure the backend sends high-priority FCM data messages for instant wake-up.
4. **Google AdMob**:
   - Replace the official Google Test AdMob App ID (`ca-app-pub-3940256099942544~3347511713`) in `AndroidManifest.xml` and Banner/Rewarded Unit IDs in production after UMP Consent SDK approval.
   - Never display ads inside email content, OTP, or security alert screens.
