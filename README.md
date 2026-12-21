# Zahnputz-Timer

Kids' tooth brushing timer: single-page, offline-first PWA (`public/`) plus a WebView Android app (`android/`). Built from the `pwa-pages-publish` skill template (server, service worker, Android shell and Pages workflow follow it; the timer UI, the NoSleep video fallback in `setAwake()` and the landscape layout are app-specific).

- **Run:** `bun src/server.ts` (`PORT`, default 8790), serves `public/` only, always `no-cache`.
- **Offline:** `public/sw.js` precaches `ASSETS` (add new files there). CI stamps `BUILD` with the commit hash so every deploy gets a fresh cache; bump it by hand only when testing locally.
- **Android:** `bun run android` wraps `public/` in a WebView app (no Gradle; SDK at `$ANDROID_HOME`, default `/data/android-sdk`) and writes `public/teeth.apk`. Signing key `android/teeth-debug.keystore` (alias `teeth`, password `android`, gitignored; override with `APP_KEYSTORE`). `APP_VERSION_CODE` sets the versionCode (CI: run number). Inside the app `window.AndroidBridge` keeps the screen on while the timer runs (`FLAG_KEEP_SCREEN_ON`), vibrates and opens the Ko-fi page (the only URL the bridge accepts).
- **Donate:** heart bottom right behind a maths gate, then a link to https://ko-fi.com/waldemarreusch: browsers show it as a link in the dialog (heart only over HTTPS / with the service worker), the APK opens it in the system browser. No third-party script is loaded. Heart and download icon hide while the timer is not idle.
- **Animals:** the circle shows a lion, tiger cub, cheetah, kitten, bulldog pup, wolf pup, bear cub, black bear or raccoon; swipe left/right on it, tap the subtle chevrons at its sides, or press the arrow keys before starting to change it (all three are idle-only, the chevrons hide while a run is active). The choice is remembered (`localStorage`). `design/animals.py` draws them all (full standalone SVGs in `design/<id>.svg`); `python3 design/animals.py --apply` regenerates the shared mouth/teeth and the `ANIMALS` data in `public/index.html`. All animals share the same mouth and 16 teeth, so the highlight logic is identical.
- **Brushing steps:** the timer runs five phases (the four back quadrants, then the front teeth). While a back quadrant is active, three icons under the buttons (a tooth with the brush above it, on the cheek side, on the tongue side) show the step: chewing tops, then outer sides, then inner sides, one third of the phase each, with a label. They sit in the duration picker's slot, which is hidden while brushing, and are hidden while idle, done and during the front teeth.
- **App icon:** sky-blue square, red timer ring and the tiger's head with the open mouth. `python3 design/icon.py` writes `public/icon.svg` (web/PWA, full bleed) and `design/icon-foreground.svg` from the tiger art in `animals.py`. The Android adaptive foreground is `android/res/drawable/ic_foreground.png` (432x432, transparent; vector drawables can't do the masks, so render `icon-foreground.svg` on black and on white in a browser and recover the alpha), the themed-icon silhouette is the hand-made vector `ic_monochrome.xml`, and `android/store/de-DE/icon-512.png` is `public/icon.svg` rendered at 512x512.
- **Get the app:** the icon bottom left (browser only) opens `public/guide.html`, an English/German tabbed guide (default from the browser language): join the Google group `waldemarreusch-beta-testers@googlegroups.com`, open the Play opt-in link, install; the direct `teeth.apk` download is the alternative. The guide is not bundled into the APK/AAB.

## Google Play bundle

`bun run bundle` (= `bun android/bundle.ts`) builds `android/dist/teeth.aab`: aapt2 (proto) + javac + D8 + bundletool + jarsigner, no Gradle. It targets API 36 (Play's requirement for new apps and updates since 2026-08-31) and needs a platform and build-tools >= 36 in the SDK; bundletool 1.18.3 is downloaded to `$ANDROID_HOME/bundletool/` on first use.

- **Upload key:** created on the first run as `android/teeth-upload.keystore` (PKCS12, RSA 4096, alias `teeth-upload`) with a random password in `android/upload-key.txt`. Both are gitignored: back them up. Register the key (its SHA-256 is printed at the end of the build) as the upload key in Play Console; Play re-signs the APKs it serves with its own app-signing key, so a Play install can't be updated over the sideloaded `teeth.apk` (and vice versa).
- **versionCode / versionName:** `APP_VERSION_CODE` (default 1) must grow with every upload; `APP_VERSION_NAME` defaults to `1.<code>`.
- **Upload:** `bun run play [--track internal] [--status draft|completed] [--fraction 0.2] [--notes "..."]` uploads `android/dist/teeth.aab` through the Publishing API. It needs the app to exist in Play Console and a service-account key (`PLAY_SERVICE_ACCOUNT_JSON`, or the file `~/.config/teeth/play-service-account.json`) whose account was invited under Users and permissions (desktop view) with release rights. Play only takes draft releases until an app has been published once: a `completed` request that gets that rejection is retried as a draft with a CI warning. Keep the key out of the repo.
- **Edge-to-edge:** at target 35+ Android draws under the system bars, so `MainActivity` pads the WebView by the system-bar and cutout insets (only when the app targets 35+; the sideload APK still targets 34 and is unchanged).

## Publish

Push to `main`; `.github/workflows/pages.yml` builds the APK and deploys `public/` to https://lordvlad.github.io/teeth/ (repo Settings > Pages > Source: GitHub Actions). CI signs the APK with the secret `ANDROID_KEYSTORE_B64` (`base64 -w0 android/teeth-debug.keystore`); without it every build gets a throwaway key and can't update an installed copy.

## Releases (Google Play)

`.github/workflows/release.yml` runs on tags `v*` (the commit must be on `main`):

| tag | track | environment | GitHub Release |
|---|---|---|---|
| `v1.2.0` | production | `play-production` (required reviewer: approve the run in the Actions tab) | release |
| `v1.2.0-RC1`, `-rc.2`, `-beta.1`, ... | `internal` (repo variable `PLAY_TEST_TRACK` = `alpha` for closed or `beta` for open testing) | `play-testing` | pre-release |

```bash
git tag -a v1.2.0-RC1 -m "Release notes shown in Play (500 characters, German)" && git push origin v1.2.0-RC1
```

- **Versions:** versionName is the tag without `v`; versionCode is `100 + run number` of the workflow, so it only ever grows (2..99 stay free for manual uploads).
- **Release notes:** the annotated tag message, sent as `de-DE`.
- **Staged production rollout:** set the repository variable `PLAY_ROLLOUT_FRACTION` (e.g. `0.2`); production then goes out to that share of users and you raise it in Play Console.
- **Secrets:** `PLAY_UPLOAD_KEYSTORE_B64` (`base64 -w0 android/teeth-upload.keystore`), `PLAY_UPLOAD_KEY_PASSWORD` (from `android/upload-key.txt`), `PLAY_SERVICE_ACCOUNT_JSON`. The signed bundle is kept as a workflow artifact for 30 days.
- **Gate:** remove the required reviewer under Settings > Environments > `play-production` to let production tags go out unattended.

## Store listing and open testing (Google Play)

- **Listing as code:** `android/store/de-DE/` holds the German texts (`title.txt` <= 30, `short.txt` <= 80, `full.txt` <= 4000 characters), the 512x512 icon, the 1024x500 feature graphic and four 1080x1920 phone screenshots (rendered from the real app with animals and timer states). `bun android/play-listing.ts --email <contact> [--dry-run]` replaces the listing on Play with them and sets the website; Play refuses the commit without a contact email.
- **Privacy policy:** `public/privacy.html` (German and English) is published at https://lordvlad.github.io/teeth/privacy.html; enter that URL in Play Console > App content > Privacy policy.
- **Check a track without releasing:** `bun android/play-upload.ts --track beta --dry-run` uploads, assigns and asks Play to validate, then discards the edit. Internal and closed testing (`internal`, `alpha`) accept releases early; open testing (`beta`) and production fail at the assignment ("Precondition check failed") until every "Set up your app" task in Play Console is done (content rating, target audience and content, data safety, privacy policy URL, ads, app access, store listing). Those forms have no API.
- **Promote a tested build:** `bun android/play-upload.ts --track beta --version-code 102 --status draft|completed [--notes "..."]` puts an already uploaded build on another track without uploading or rebuilding (add `--dry-run` to check first).
- **Switch release candidates to open testing:** once the dry run passes, set the repository variable `PLAY_TEST_TRACK` to `beta` (Settings > Secrets and variables > Actions > Variables); `-RC` tags then go to open testing instead of internal.

## Homelab

systemd user unit `~/.config/systemd/user/teeth.service` (`PORT=8791`), published as Tailscale Service `svc:teeth` -> https://teeth.anchovy-crocodile.ts.net/ via `tailscale serve --service=svc:teeth --https=443 --bg http://127.0.0.1:8791`. Static files need no restart.
