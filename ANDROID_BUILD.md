# Building the Sarees Hub Android APK

## Prerequisites (one-time setup on your computer)

1. **Android Studio** — download free from https://developer.android.com/studio  
   This installs Java, the Android SDK, and Gradle automatically.

2. **Node.js 22+** — already installed if you work on the web app.

## Steps to build the APK

### 1. Clone & install
```bash
git clone https://github.com/goodooruchowdappa/Sareeshub.git
cd Sareeshub
npm install
```

### 2. Create `.env` with your Supabase credentials
```bash
cp .env.example .env
# Edit .env — fill in PUBLIC_SUPABASE_URL and PUBLIC_SUPABASE_ANON_KEY
```

### 3. Build the static web bundle
```bash
npm run build:app
```
This builds Astro in static mode into `dist-app/` and syncs it to the Android project.

### 4. Open in Android Studio
```bash
npm run open:android
# OR: npx cap open android
```

### 5. Build the APK in Android Studio
- Menu → **Build → Build Bundle(s) / APK(s) → Build APK(s)**
- Wait ~2 minutes
- Click **locate** in the notification — APK is at:  
  `android/app/build/outputs/apk/debug/app-debug.apk`

### 6. Install on phone
Send the APK file via WhatsApp or Google Drive, then open it on the phone.  
On the phone: Settings → Security → **Allow installation from unknown sources** (one-time).

---

## Why no Play Store?

No account needed. Share the APK directly — WhatsApp, Telegram, Google Drive, or a download link on the website.

## App features

- Full Sarees Hub map — search shops, filter by type/tag
- Native GPS ("Shops near me")
- Shop profiles, photos, call/WhatsApp/directions
- Admin dashboard (admin users only)
- Flying bird advertisement
- Works on Android 7+ (API 24+)

## App config

`capacitor.config.ts` → `server.url = "https://sareeshub.in"`  
The app is a **WebView wrapper** — it loads your live Vercel site inside the app shell.  
This means every update you deploy to the web is instantly live in the app too — no rebuild needed.

## To use fully offline / bundle the web files

Remove the `server:` block from `capacitor.config.ts`, then rebuild:
```bash
npm run build:app
npm run open:android
```
Then rebuild APK in Android Studio.
