<div align="center">
  <img src="src-tauri/icons/icon.png" alt="YIERBUBU Yier & Bubu" width="88" height="88" />
  <h1>YIERBUBU · Yier &amp; Bubu</h1>
  <p>
    <strong>A lightweight, transparent, always-on-top keyboard-typing desktop pet: Yier &amp; Bubu</strong><br />
    <sub>Built with Rust + Tauri v2 + TypeScript Canvas 2D · Two characters with shift handover · 3D perspective key projection · Head-rubbing and cheek-pinching interactions · Rich slacking-off easter eggs</sub>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Version-v0.2.0-f28ba6?style=flat-square" alt="Version v0.2.0" />
    <img src="https://img.shields.io/badge/Tauri-v2%20%2B%20Rust-c98660?style=flat-square&logo=tauri&logoColor=fff" alt="Tauri v2 + Rust" />
    <img src="https://img.shields.io/badge/Frontend-TypeScript%20%2B%20Canvas%202D-583a2e?style=flat-square&logo=typescript&logoColor=fff" alt="TypeScript + Canvas 2D" />
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%2010%2F11%20%7C%20Ubuntu%20Xorg%20%7C%20Web%20Preview-818cf8?style=flat-square" alt="Platform macOS, Windows, Ubuntu Xorg & Web" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square" alt="MIT License" /></a>
  </p>

  <p>
    <a href="#demos"><strong>🎬 Live Demos</strong></a> &nbsp;·&nbsp;
    <a href="#features"><strong>✨ Features &amp; Easter Eggs</strong></a> &nbsp;·&nbsp;
    <a href="#interactions"><strong>🎮 Interaction &amp; Idle Behavior</strong></a> &nbsp;·&nbsp;
    <a href="#settings"><strong>⚙️ Settings &amp; System Tray</strong></a> &nbsp;·&nbsp;
    <a href="#character-packs"><strong>🎨 Character Packs</strong></a> &nbsp;·&nbsp;
    <a href="#quickstart"><strong>🛠️ Run &amp; Package</strong></a>
  </p>
</div>

> English fork of [RedIce007/YIERBUBU](https://github.com/RedIce007/YIERBUBU).

<br />

<a id="demos"></a>

## 🎬 Live Demos

<table>
  <tr>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/hero-yier-typing.webp" alt="Demo of Yier typing in real time, pink-glow perspective key projection, sweating from rapid typing, three mouse buttons, head rubbing, and cheek pinching" width="100%" />
      <br />
      <strong>🐼 Yier · Live Typing × Sweating × Head Rub &amp; Cheek Pinch</strong>
      <br />
      <sub>Global keyboard &amp; mouse and three buttons synced in real time · 3 seconds of rapid typing triggers sweating · Drag the head to rub it / drag the cheek to pinch it</sub>
    </td>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/hero-character-switch.webp" alt="Demo of the 4.7-second shift handover between Yier and Bubu, and Bubu's white-glow key projection" width="100%" />
      <br />
      <strong>🔄 Yier ↔ Bubu · 4.7s Shift Handover Animation</strong>
      <br />
      <sub>Hop off the chair, run over, and high-five to hand over · Yier's pink-and-white keycaps glow pink / Bubu's classic gray keycaps glow white</sub>
    </td>
  </tr>
</table>

---

<a id="features"></a>

## ✨ Core Features &amp; Animated Easter Eggs

<table>
  <tr>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/demo-entrance-exit.webp" alt="Demo of the pop-in entrance from behind the keyboard at launch and the kick-the-desk clock-out animation on tray quit" width="100%" />
      <br />
      <strong>✨ Launch "Pop-In" Entrance × 🚪 Tray "Kick Desk &amp; Clock Out" Exit</strong>
      <br />
      <sub>Peeks out from behind the keyboard and pops in to sit down at launch · On tray quit, frowns, kicks the keyboard away, and writes "Clocked out" by hand before strolling off</sub>
    </td>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/demo-idle-fishing-phone.webp" alt="Demo of long-idle rotation: Yier slacking off on the swivel chair and Bubu glancing around while sneaking a look at their phone" width="100%" />
      <br />
      <strong>🐟 Long-Idle Rotation: Swivel-Chair Slacking × 📱 Sneaking Phone Time</strong>
      <br />
      <sub>After 2 minutes without input it rotates automatically: slides away from the desk, puts feet up and slaps a big fish with "Slacking off…", or glances left and right while sneaking a look at the phone</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/demo-idle-drinks.webp" alt="Demo of short-idle random breaks: sipping hot tea, sucking bubble tea, stretching, rubbing the face, whistling, and the character-specific makeup touch-up and nose picking" width="100%" />
      <br />
      <strong>🎲 Short-Idle Random Breaks: Drinks × Fun Little Actions</strong>
      <br />
      <sub>Triggered at random after 25–45 seconds idle: sipping hot tea, sucking bubble tea, stretching, rubbing the face, whistling, plus Yier's makeup touch-up / Bubu's nose picking</sub>
    </td>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/demo-eat-snacks.webp" alt="Demo of right-click snack requests: Yier eating instant noodles from a cup and Bubu gnawing on a chicken drumstick" width="100%" />
      <br />
      <strong>🍜 Right-Click Meals: Instant Noodles × 🍗 Chicken Drumstick</strong>
      <br />
      <sub>Feed them any time via right-click "Interact → Eat Something": Yier holds a cup and slurps instant noodles, Bubu lifts a big drumstick and chews with puffed cheeks</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/demo-sleep-settings.webp" alt="Preview of dozing on the desk late at night or after deep idle and waking up with a start, plus the standalone Settings window and system tray" width="100%" />
      <br />
      <strong>💤 Late-Night Nap &amp; Startled Wake × ⚙️ Standalone Settings Window &amp; Tray Controls</strong>
      <br />
      <sub>Late at night or after sitting idle, the pet naps on the desk with floating Zzz and wakes up straight back to work the moment you touch the keyboard or mouse. Open Settings from the pet's right-click menu</sub>
    </td>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/demo-rest-mouse.webp" alt="Demo of the rest reminder face rub with a 'Click me to stretch' bubble, keyboard & mouse orientation flipping, and three-button mouse animations" width="100%" />
      <br />
      <strong>⏰ Rest Reminder × 🖱️ Keyboard &amp; Mouse Orientation &amp; Three-Button Sync</strong>
      <br />
      <sub>Rubs the face at the set time, and clicking the bubble stretches together · Supports normal/reversed keyboard & mouse placement and left/right/wheel mouse button animations</sub>
    </td>
  </tr>
</table>

- **🐼🐻 Yier & Bubu, two characters with shift handover**: Carefully drawn from standard three-view references. Each character has its own keycap colors, mouse, and office chair. Switching characters plays the full 4.7-second chair-hop-and-high-five handover animation, and you can import external two-character `.ybpack` character packs.
- **⌨️ Global keyboard & mouse sync + gaze tracking + rapid-typing sweat**: Even when another app has focus, the pet keeps typing along in real time, reacts to the left/right/wheel mouse buttons and mouse movement, and turns its gaze with the key position. Typing rapidly for more than 3 seconds makes it break a sweat.
- **✨ 3D perspective key projection & custom peripherals**: Supports `87 / 98 / 104 / 108` key layouts and flipping the keyboard & mouse orientation. With key projection on (off by default), struck keycaps float up along the original perspective with a fading 3D light beam: pink for **Yier**, crisp white for **Bubu**.
- **🫶 Head-rubbing and cheek-pinching interactions + right-click requests**: Left-drag the head for a springy head rub, drag the left cheek to pinch and stretch the face, or drag the body or keyboard to move freely. The right-click menu lets you feed instant noodles / a chicken drumstick, serve hot tea / bubble tea, or request face rubbing, stretching, whistling, and character-specific actions.
- **🎲 10 idle easter eggs + sitting-too-long rest reminders**: As idle time grows, the pet naturally triggers short breaks, swivel-chair slacking, phone peeking, and late-night desk naps, plus the launch "pop-in" entrance and the quit "kick desk & clock out" exit. Customizable rest reminders make the pet rub its face at the set time and stretch with you at the click of a bubble.
- **🪶 Lightweight native cross-platform experience**: Built on Rust + Tauri v2, supporting **Windows 10/11, macOS, and Ubuntu (Xorg)**. Transparent and borderless, no taskbar entry, multi-monitor position memory, out-of-bounds-safe scaling, opacity control, hover fade in click-through mode, launch at login, and in-app updates are all included.

---

<a id="interactions"></a>

## 🎮 Interactions &amp; Idle Behavior

### Desktop Interactions at a Glance

| Action | Effect |
| --- | --- |
| **Left-press and drag the top of the head** | Rubs Yier's / Bubu's head; the head sways springily in the drag direction |
| **Left-press and drag the left cheek** | Pinches Yier's / Bubu's face; the cheek stretches with the drag direction and distance and springs back on release |
| **Left-drag the body or keyboard** | Moves the transparent pet window freely and remembers its position across screens |
| **Tap a pet keycap** | Directly triggers that keycap's strike and key projection |
| **Global typing / mouse movement / three mouse buttons / wheel** | The foreground app receives input as usual while the pet syncs typing, key effects, and mouse gripping in real time and wakes from idle |
| **Right-click the character (Windows / macOS / Linux)** | Opens the quick menu: Settings, hand over to the other character, request an interaction, hide, pause input response, turn on click-through, or quit |
| **Click the tray / menu bar icon** | Opens the system quick menu (Windows: right-click the tray; macOS: click the menu bar; Linux: click the tray) |
| **Click or right-click the macOS Dock icon** | Quickly shows the pet again, turns off click-through, opens Settings, or resets the position |

> On macOS, when "Show above full-screen apps" is on, the Dock icon is hidden; use the menu bar icon instead.

### Right-Click Interactions

| Category | Available actions |
| --- | --- |
| **Eat Something** | Eat instant noodles, eat a chicken drumstick |
| **Drink Something** | Drink hot tea, drink bubble tea |
| **Do Something** | Rub face, stretch, whistle, character-specific action (Yier's makeup touch-up / Bubu's nose picking) |

While a requested action plays, the foreground app still receives keyboard and mouse input as usual.

### Idle Timeline

| Idle stage | Trigger | Performance |
| --- | --- | --- |
| **Short-idle break** | Idle for 25–45 seconds (35% chance, 3-minute cooldown) | Randomly plays **☕ drinking hot tea**, **🧋 drinking bubble tea**, **🥰 rubbing face**, **🙌 stretching**, **🎵 whistling** (half weight), or a character-specific action (**🎀 Yier's makeup touch-up** / **Bubu's nose picking**) |
| **Long-idle slacking off** | 2 consecutive minutes without input during normal hours | Automatically alternates between **🐟 swivel-chair slacking** and **📱 sneaking phone time** |
| **Late-night / deep nap** | 2 minutes idle during `23:00–05:00`, or 8 minutes idle at any time | Enters **💤 dozing on the desk** (floating Zzz); any keyboard or mouse input wakes it straight back to work |

> After pausing input response, the pet still plays idle animations on the timeline as normal. Turning off system animation effects does not affect the pet's actions either.

### Sitting-Too-Long Rest Reminder

Turn it on under "Settings → Rest Reminder". The default interval is 30 minutes, with two strategies: "Only if no slacking-off action triggered (slacking off / phone peeking resets the timer)" and "Remind at the set time". When the time comes, the pet rubs its face and shows "Time for a break", then after 3 seconds a "Click me to stretch" bubble pops up; click it within 60 seconds to stretch together, or it dismisses itself on timeout.

### 🌐 Language: English / 简体中文

**Settings → Appearance → Language** switches the whole app between English and Simplified Chinese (the original upstream wording) without restarting: pet, pet menu, Settings, update window, tray / Dock / context menus, and the hand-drawn signs on the canvas (e.g. "Bye!" ↔ 下班, "Slacking…" ↔ 摸鱼中…, "BREAK" ↔ 休息时间到). macOS permission prompts follow the system language.

### 📷 Camera Presence (Beta, off by default)

Turn on **Settings → Camera Presence → "Notice me with the camera"** and the bears copy what you do — lazy bears that work when you work and slack when you slack:

| You… | The bears… |
| --- | --- |
| **Type or use the mouse** | Copy you, always. Keyboard & mouse input counts as "you are here and awake", whatever the camera thinks |
| **Sit there without working** (~1 min, no input) | Procrastinate too (swivel-chair fishing / phone) |
| **Pick up your phone** (phone in view or eyes down, no typing for 5 s) | Sneak a look at their phone too, and put it away when you do |
| **Leave the desk** (no face or person for ~12 s) | Slack off right away; after ~3 min away they nap |
| **Come back while they slack** | Keep slacking for 3 s, then realise they are being watched — sweat drop, back to work (start typing and they are caught at once) |
| **Smile at them** (about 1 s) | Smile back with "^ ^" eyes for as long as you keep smiling (with eye tracking: only when you look at them) |
| **Stare at them for 3 s** (eye tracking, after calibration) | Slacking? Caught at once — sweat drop, back to work. Working? They look back at you and smile |
| **Don't look at them for 2 minutes** (eye tracking, opt-in **Boss mode** in Timing) | Boss is not watching: they slack off even while you type, until you stare them back to work (they never fall asleep from this) |
| **Close your eyes, or cover them with your hand** (3 s, not typing) | Nobody is watching — they start procrastinating right away. Open your eyes and 3 s later they notice: sweat drop, back to work |
| **Doze off at the desk** (eyes closed ~20 s — not just looking down — and no typing for a minute) | Fall asleep too |
| **Come back / wake up / type while they nap** | Keep sleeping — keyboard and mouse won't wake them. **Pat or pinch the pet** (any click on it) to wake them. This applies to every nap while the feature is on |
| **Drink** (a mug, bottle or glass at your mouth — or your hand at your mouth with your head tilted back) | Drink too: mug → hot tea, anything else → bubble tea. One full loop per sip |
| **Eat** (food at your mouth, or your hand going to your mouth again and again) | Eat too: bowl / fork / spoon → cup noodles, anything else → drumstick |

**Timing:** Settings → Camera Presence → **Timing** sets how quickly they react: slack off after you stop working (default 60 s), after you have not looked at them (120 s), after your eyes are closed (3 s), how long closed eyes take to count as dozing off (20 s), and how long until they notice you are back (3 s).

**Eye tracking:** in Settings → Camera Presence, click **Calibrate**. The pet hops to a few spots across your screens (side displays included); look at it at each spot (~20 s). After that it knows when you are looking at it, wherever you move it. Every click or pat on the pet, and every time you drag it somewhere new, also teaches it a little more. It is coarse (about a hand's width on screen), so it works best with the pet off to the side or on another display.

Detection runs on-device with [MediaPipe](https://ai.google.dev/edge/mediapipe) (Face Landmarker for eyes and head pose, Hand Landmarker, EfficientDet-Lite0 for cups / food / phones — all bundled in the app, no network). About one low-resolution frame per second is analysed in memory; nothing is drawn, recorded, saved or uploaded. Settings shows a live **"Camera sees: …"** line (face, eye scores, hands, objects) — handy for checking what it detects. On macOS the first use shows the system camera prompt; if you denied it, re-enable it in **System Settings → Privacy & Security → Camera**. The camera LED stays on while the feature is enabled.

**Trying it without a webcam:** run `npm run tauri:dev` (or `npm run dev` and open `http://127.0.0.1:1420/?camera=sim`), then in the pet window's devtools console use `petPresence.away()`, `petPresence.back()`, `petPresence.snack('cup')` / `petPresence.snack('sandwich')`, `petPresence.sleep()` / `petPresence.wake()` (you dozing off / waking up), `petPresence.phone(true|false)`, `petPresence.touch()` and `petPresence.state()`. With `?camera=sim` the feature is faked as on, so naps lock without a camera.

---

<a id="settings"></a>

## ⚙️ Standalone Settings &amp; System Tray

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>🎛️ Standalone Settings Window (Right-click the character → "Settings…")</strong>
      <ul>
        <li><strong>Character &amp; Appearance</strong>: Switch between "Yier / Bubu" or an external character pack with a live handover; supports continuous <code>25%–150%</code> scaling and <code>10%–100%</code> opacity (in click-through mode, hovering fades it to at most <code>50%</code>)</li>
        <li><strong>Window &amp; Startup</strong>: One-click toggles for "Always on top" and launch at login; macOS supports "Show above full-screen apps", and Windows supports <strong>Game Mode</strong> to run as administrator and autostart</li>
        <li><strong>Keyboard &amp; Mouse &amp; Interaction</strong>: Toggle 3D key projection (off by default), customize the <code>87 / 98 / 104 / 108</code> key layout and the keyboard &amp; mouse orientation</li>
        <li><strong>Rest Reminder</strong>: Customize the reminder interval and trigger condition</li>
        <li><strong>Version &amp; Updates</strong>: Check for updates manually or automatically at launch (GitCode first, falling back to GitHub), and install after confirming; for self-hosted releases see the <a href="docs/release-guide.md">Three-Platform Release Guide</a></li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <strong>📌 System Tray / Menu Bar Menu (Yier avatar)</strong>
      <ul>
        <li><strong>Settings</strong>: Quickly open the standalone Settings window</li>
        <li><strong>Hide / Show Pet</strong>: Tuck the pet away or bring it back at any time</li>
        <li><strong>Pause / Resume Input Response</strong>: Temporarily stop listening to keyboard and mouse actions</li>
        <li><strong>Turn Click-Through On / Off</strong>: Click through to the windows underneath (the toggle state is remembered), so the pet never gets in the way of work or games</li>
        <li><strong>Reset Position / Quit</strong>: Snap back to the bottom-right of the main screen in one click, or quit after playing the "Kick Desk &amp; Clock Out" animation</li>
      </ul>
    </td>
  </tr>
</table>

> [!NOTE]
> **Local privacy and settings persistence**: When another window has focus, all keyboard and mouse input is still received by the foreground app as usual. The pet only uses action events in local memory to drive its animations, and does not record or upload any input content. All preferences and window coordinates are saved automatically at:
> - Windows: `%APPDATA%\local.yierbubu.app\desktop.json`
> - macOS: `~/Library/Application Support/local.yierbubu.desktop/desktop.json`
> - Linux: `~/.config/local.yierbubu.app/desktop.json` (`XDG_CONFIG_HOME` is supported)

---

<a id="character-packs"></a>

## 🎨 Character Packs (`.ybpack`)

The desktop app supports importing two-character external character packs (`.ybpack`) in the v1 vector format offline. You can import them, switch members, switch back to the built-in Yier / Bubu, or uninstall them at any time from the Settings page, without affecting the built-in animations or settings:

- **Import guide for users and creation tutorial for authors**: [Character Pack Guide for Users and Authors](docs/character-pack-guide.md)
- **v1 data format and error code specification**: [Character Pack Format Specification](docs/character-pack-format.md)
- **Copyable sample pack directory**: [examples/character-packs/sprouts-starter/](examples/character-packs/sprouts-starter/)
- **Offline validation and packing commands**: `node scripts/ybpack.mjs validate <directory-or-.ybpack>` / `node scripts/ybpack.mjs pack <directory> -o <output.ybpack>`

---

<a id="quickstart"></a>

## 🛠️ Run Locally &amp; Package

Prerequisites: **Node.js 18+** (Node.js 22 recommended on Linux) and **Rust (`cargo`)** (only needed for desktop builds; browser-only preview needs just Node.js).

```bash
# 1. Install dependencies
npm install

# 2. Launch the transparent desktop pet (Tauri v2 dev mode, uses port 1420 by default)
npm run tauri:dev

# Or: quick preview in the browser only (shares port 1420 with desktop dev mode)
npm run dev

# 3. Build the desktop installer for the current platform (to validate only the frontend, run npm run build)
npm run tauri:build
```

<details>
<summary>🪟 <b>Windows Packaging, Installation, and Upgrade-in-Place Notes (NSIS Installer)</b></summary>

<br />

After running `npm run tauri:build`, a standard **NSIS installer** is generated at:

```text
src-tauri/target/release/bundle/nsis/YIERBUBU_<version>_x64-setup.exe
```

- The installer puts the program in its own directory, creates shortcuts automatically, and registers a standard uninstall entry under Windows "Installed apps".
- To upgrade, just run the newer installer, which **upgrades in place and fully preserves user settings** (`%APPDATA%\local.yierbubu.app\desktop.json`).
- To sync keyboard and mouse while a game or app runs with administrator privileges, turn on "Game Mode" in Settings.

</details>

<details>
<summary>🍎 <b>macOS Packaging, DMG Image, and "Input Monitoring" Permission Notes</b></summary>

<br />

After running `npm run tauri:build` on macOS, the app bundle and DMG image are generated at the paths below (`<arch>` is `aarch64` for Apple Silicon or `x64` for Intel; CI release artifacts are the universal `_universal.dmg`):

```text
src-tauri/target/release/bundle/macos/YIERBUBU.app
src-tauri/target/release/bundle/dmg/YIERBUBU_<version>_<arch>.dmg
```

- Drag `YIERBUBU.app` into the "Applications" folder to use it.
- The first time you turn on background global keyboard & mouse sync, open "Settings… → Global keyboard & mouse sync" and click "Request Access", then allow `YIERBUBU` under **Privacy & Security → Input Monitoring** in System Settings (reopen the app if the system prompts you to).
- Local builds use an ad-hoc signature and are not notarized by Apple, which is fine for use on your own machine. With an ad-hoc signature, the "Input Monitoring" permission is invalidated after every rebuild or upgrade; remove the old entry in System Settings and grant it again, or run `tccutil reset ListenEvent local.yierbubu.desktop`.

</details>

<a id="ubuntu"></a>

<details>
<summary>🐧 <b>Ubuntu 22.04 / 24.04 Run and .deb Packaging Notes (Xorg)</b></summary>

<br />

- Global keyboard & mouse sync requires logging in to **Ubuntu on Xorg (X11)**. Under Wayland, only keyboard and mouse input inside the pet window is handled, and always-on-top and position restore may be limited by the desktop environment.
- Before running or building the desktop app, enable the Universe repository and install system dependencies such as WebKitGTK 4.1. To stay compatible with both 22.04 and 24.04, build on **Ubuntu 22.04 amd64**. See the [Ubuntu 22.04 compatibility notes](docs/ubuntu-22.04.md) · [dependency install, build, and acceptance steps](docs/ubuntu-24.04.md).

```bash
npm ci
npm run tauri:build -- --bundles deb -- --locked
sudo apt install ./src-tauri/target/release/bundle/deb/*.deb
```

After installing, launch **YIERBUBU** from the app list, or run `yierbubu` in a terminal.

</details>

---

## 📄 License

This project is open source under the [MIT License](./LICENSE).

---

## ☕ Support the Author

<p align="center">
  <a href="docs/wechat-appreciation.jpg">
    <img src="docs/wechat-appreciation.jpg" alt="WeChat appreciation QR code" width="360" />
  </a>
</p>
