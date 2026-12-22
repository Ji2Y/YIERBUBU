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

## 6. Camera v2: "lazy bears" that copy the owner

Feedback from the first real-webcam test on a Mac: the pet stopped copying the keyboard. Causes: the
camera's opinion overrode input (a false "away" made typing ignored), and looking down at the keys reads
as closed eyes, so the owner was judged "asleep" and the pet went into its locked nap.

- Keyboard & mouse input now always means "here and awake" (tracker `noteInput`); the pet keeps copying.
- Every nap is locked while the camera feature is on (first Mac test: moving the mouse woke a sleeping Bubu,
  which should not happen); only a click on the pet wakes it.
- Dozing off needs ~10 s of closed eyes and 30 s without input.
- Procrastinate like the owner: on the phone (phone in view or eyes down, no input 5 s) → phone; present
  and idle ~1 min → slack off. Typing during the 3 s "noticing" grace catches the pet at once.
- Hand Landmarker added: a weakly detected glass held at the lips, or a hand at the mouth with the head
  tilted back, counts as drinking (→ bubble tea; a mug → hot tea); repeated hand-to-mouth counts as eating.
  A chin resting on a hand does not.
- Robustness on macOS/WebKit: the hidden video stays on screen at 1% opacity, is restarted if paused,
  frozen or failed frames are skipped instead of counting as "nobody here", and errors show in Settings.
- Settings shows a live "Camera sees: …" diagnostics line.

## 7. Real-webcam fixes on the M4 Mac

- The new webcam rejected the requested video settings (WebKit "Invalid constraint"): the camera request now
  falls back to looser settings, then any video.
- Eyes closed for 3 s (no typing) = nobody watching → the bears procrastinate; eyes open → 3 s later they get
  caught. Eye thresholds adapt to the owner's normal open-eye score (a high webcam reads open eyes as ~0.36).
- Sampling twice a second (face every time; hands and objects every other time).

## 8. Eye tracking: does the owner look at the pet?

- Gaze features from the face mesh (head turn and tilt, iris position in each eye, face position and size),
  mapped to screen points by a small ridge-regression model (`src/presence/gaze.ts`).
- Calibration from Settings: the pet hops to 5 spots on the largest screen and 3 on another, the owner looks at it.
  Clicks on the pet add samples as well. Stored per machine (localStorage).
- Stare at the pet for 3 s: if they slack off, they are caught; if they work, they look back and smile ("^ ^" eyes).
- Boss mode: not looked at for 2 minutes → they slack off even while the owner types, until stared at.
- Native commands `pet_screen_geometry`, `move_pet_window`, `request_gaze_calibration` (logical coordinates).
- Tests: `node scripts/check-gaze.mjs`.

## 9. Adjustable camera timings

- Settings → Camera Presence → Timing: idle before slacking (60 s), not looked at (120 s), eyes closed (3 s),
  notice delay (3 s). Stored in the Rust settings file (`cameraTiming`, validated ranges), applied live.

## 10. Drinking fixes and smiling back

- Drinking no longer adds up to "asleep" or "eyes shut": closed eyes must be seen without interruption, eyes are
  not judged while something is at the mouth (and 8 s after), no dozing off within 20 s of a snack; more sips right
  after a recognised drink stay drinking instead of "eating".
- One full loop per sip: a sip is reported once when it starts; a new one needs the mouth clear for ~3 s. The
  "at the mouth" area is tighter below the mouth, so a cup held at chest height between sips does not count.
- Smile at the bears (mouth-smile blendshapes, held ~1 s) and they smile back with "^ ^" eyes while you smile;
  with eye tracking calibrated, only when you look at them.

## 11. Dozing off is harder to trigger by accident

- Report: Bubu fell asleep "so quick". Looking down (reading, phone, keyboard) makes the eyelids read as closed.
- Closed eyes no longer count while the eyes look down; dozing off needs 20 s of closed eyes (new Timing setting
  "Nap when your eyes are closed for", 5–600 s) and a minute without typing.

## 12. Boss mode no longer puts the bears to sleep; opt-in

- Report: the bear slept a lot and seemed to ignore the keyboard. Boss mode (not looked at for 2 min → ignore
  typing) also stopped counting typing as activity, so after ~7 min of steady typing the long idle turned into a
  (locked) nap. Typing now always counts as activity; boss mode never leads to a nap.
- Boss mode is now an opt-in checkbox under Timing (off by default), since coarse webcam gaze often misses that
  the owner is looking.

## Known gaps

- Camera v2 is tested with unit tests, simulated-camera browser flows and fake camera feeds in Chromium;
  it still needs a run on the Mac with the real webcam (the Settings "Camera sees" line helps there).
- Head-tilt (drinking) and eating-by-gesture thresholds are first guesses and may need tuning per person.
- macOS CI jobs were repeatedly cancelled by GitHub runner capacity, so the macOS-only code (Dock menu)
  has not been compiled in CI yet.
- Character-pack author validation messages stay English (they were English upstream too).
