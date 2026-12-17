# Fork work log (Ji2Y/YIERBUBU)

What this fork changed on top of [RedIce007/YIERBUBU](https://github.com/RedIce007/YIERBUBU), in order.
All work lives on branch `claude/stoic-newton-5yh5c7` (pull request #1 into this fork's `main`); nothing was sent
to the upstream repository.

## 1. Sync with upstream

- Fast-forwarded the fork from upstream v0.1.x to upstream `main` (`785aa71`, v0.2.0): reworked
  animations, character plugin runtime and `.ybpack` character packs, rest reminders, Windows/macOS fixes.

## 2. English translation — `35c1370`

- Translated all UI text, tray / Dock / context menus, settings, update dialog, macOS permission prompts,
  code comments, docs, check scripts and test fixtures from Chinese to English.
- Redrew the hand-drawn canvas text in English: "Bye!" (clock-out sign), "Slacking…" (fishing),
  "Pop!" (entrance), "Slurp~" (bubble tea), "BREAK" (rest reminder), "Space" (space bar).
- Kept the internal character ids `一二` / `布布` (saved settings and the Rust enum depend on them);
  display names are Yier / Bubu.
- Fixed an unescaped `&` in `Info.plist`.

## 3. Camera presence (beta, off by default) — `9860692`, extended later

On-device webcam watching in the pet window (MediaPipe in WASM, models bundled, ~1 frame/s, nothing
recorded or uploaded). Settings → Camera Presence.

| Camera sees | Pet does |
| --- | --- |
| Owner leaves (no face / person ~12 s) | Stops mirroring keyboard & mouse, slacks off immediately |
| Owner away ~3 min | Falls asleep |
| Owner back while it slacks | Keeps slacking 3 s, then notices it is watched: sweat drop, back to work |
| Owner back while it sleeps | Keeps sleeping; only a click on the pet wakes it |
| Owner dozes off (eyes closed ~8 s) | Falls asleep too (same click-to-wake rule) |
| Owner eats / drinks near the mouth | Plays tea / bubble tea / cup noodles / drumstick for at least one full loop |

- Code: `src/presence/` (`presenceTracker.ts` pure logic, `cameraPresence.ts` camera + MediaPipe,
  `status.ts` status shown in Settings), pet reactions in `src/main.ts`.
- Models in `public/models/` (Face Landmarker with eye-blink scores, EfficientDet-Lite0 int8), WASM runtime
  copied from `node_modules` by a Vite plugin (`vite.config.ts`).
- macOS: `NSCameraUsageDescription`, camera entitlement (`src-tauri/Entitlements.plist`).
- Preference `cameraPresence` stored by the Rust settings file.
- Dev-only console hook `petPresence.*` and `?camera=sim` to try everything without a webcam.
- Tests: `node scripts/check-camera-presence.mjs`.

## 4. CI fixes — `d647605`, `615a08c`

- The A1 pixel check compared against a pre-translation commit; rebaselined it on the translation commit.
- Headless Chrome sometimes needs >15 s to start on a cold runner (font cache); raised the startup wait
  to 60 s in every check script.

## 5. Language switch: English / 简体中文

- Settings → Appearance → Language, applied live in every window.
- Frontend: `src/i18n.ts` (`t()`, `translatePage()`), dictionaries in `src/i18n/zh/`. Chinese uses the original
  upstream wording; canvas art switches between the English drawings and the original Chinese ones.
- Native: `src-tauri/src/i18n.rs` (`tr()` / `trf()`); tray, Linux context menu, macOS Dock menu, pet-menu
  labels, window titles and user-facing errors relabel on change. macOS permission prompts are localized
  via `src-tauri/macos/zh-Hans.lproj/InfoPlist.strings` (they follow the system language).
- Tests: English pixels unchanged vs the translation commit; Chinese pixels identical to upstream `785aa71`;
  `cargo test` includes a check that every `tr()` string has Chinese.

## Known gaps

- Not yet run on a real Mac with a webcam (CI builds and tests macOS; the camera path was tested in
  Chromium with fake camera feeds).
- Eating/drinking detection uses a general object detector (cup, bottle, food) near the mouth, so it
  will sometimes miss.
- Character-pack author validation messages stay English (they were English upstream too).
