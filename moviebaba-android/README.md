# MovieBaba — Android Studio Editable Project (Kotlin)

Open this folder directly in **Android Studio** to edit, customize, run on your phone/emulator, and export `.apk` / `.aab` builds.

## How to Open & Build
1. Install **[Android Studio](https://developer.android.com/studio)** (includes JDK 17 & Android SDK).
2. Open this folder: `/Users/ritesh/.gemini/antigravity/scratch/moviebaba-android`.
3. Wait ~1 minute for Gradle to sync automatically (uses Gradle `8.9`, AGP `8.7.3`, Kotlin `2.0.21`).
4. Click **Run ▶** to install on your phone/emulator, OR go to **Build → Build Bundle(s) / APK(s) → Build APK(s)** to export `app-debug.apk`.

## Where to Edit Common Settings
| What to change | File |
| --- | --- |
| App name (`MovieBaba`) | `app/src/main/res/values/strings.xml` |
| Package ID (`in.co.moviebaba.app`), version | `app/build.gradle.kts` |
| Theme colors (`#05070E`, `#2F80FF`, `#FF2A55`) | `app/src/main/res/values/colors.xml` |
| Switch offline bundle ↔ live `https://moviebaba.co.in` | `MainActivity.kt` (`USE_LIVE_SITE = false` / `true`) |
| Movies, series, UI, CSS, posters, player | `app/src/main/assets/www/` |
| Launcher icons | `app/src/main/res/mipmap-*/` and `drawable/ic_launcher_foreground.png` |

## Built-in Native Features
- **100% offline bundled UI** via `WebViewAssetLoader` (ES Modules, `localStorage`, posters, Cinema Canvas player).
- **Smart Android Back button** — exits fullscreen video → closes player/modals → navigates back → exits app.
- **Real `.mp4` downloads** via Android `DownloadManager` with system notification progress.
- **Landscape fullscreen video** & Picture-in-Picture support.
- **Zero-flash dark obsidian launch theme** (`#05070E`).
