# Language switch & camera presence — change log / 更新日志

English first, 中文在下方。

---

## English

### Summary

This contribution adds three things to YIERBUBU, on top of the latest `main` (including the AirPods Max accessories):

1. **An English / Simplified Chinese language switch.**
2. **Camera Presence (beta, off by default):** the bears watch the owner through the webcam and copy them — work when they work, slack off when they slack off, snack when they snack, nap when they doze off.
3. **Eye tracking:** the bears notice when the owner looks at them, wherever the pet is on any screen.

Everything runs on-device. No video is recorded, saved or uploaded.

### 1. Language switch (English / 简体中文)

- **Settings → Appearance → Language**, applied live in every window: pet, pet menu, Settings, update window, tray / Dock / Linux context menus, window titles and error messages.
- **First run follows the system language:** a Chinese system gets Chinese, anything else gets English. Existing Chinese users therefore keep a Chinese UI.
- **Chinese uses the original upstream wording.** The hand-drawn canvas art switches with the language: 下班 ↔ "Bye!", 摸鱼中… ↔ "Slacking…", 休息时间到 ↔ "BREAK", 粗现 ↔ "Pop!", 滋~ ↔ "Slurp~", 空格 ↔ "Space".
- **Pixel-identical:** Chinese mode draws exactly like upstream `785aa71`, and English mode is unchanged.
- **macOS permission prompts** are localized through `zh-Hans.lproj/InfoPlist.strings`, so they follow the system language.
- **Code:**
  - Frontend: `src/i18n.ts` (`t()`, `translatePage()`), with dictionaries in `src/i18n/zh/`.
  - Native: `src-tauri/src/i18n.rs` (`tr()`, `trf()`), with a test that every native string has Chinese.
- **Translated to English:** code comments, docs and test fixtures. Internal ids (`一二` / `布布`) are unchanged, so saved settings keep working.

### 2. Camera Presence (beta, off by default)

Turn it on under **Settings → Camera Presence**.

| Owner | Bears |
| --- | --- |
| Types / uses the mouse | Copy them. Input always counts as "here and awake", whatever the camera thinks |
| Sits there without working (default 60 s) | Procrastinate (fishing / phone) |
| Picks up their phone (phone in view or eyes down, no typing) | Take out their phone too |
| Closes or covers their eyes (default 3 s) | Nobody is watching: they slack off |
| Leaves the desk (~12 s) | Slack off; after ~3 min they nap |
| Comes back / opens their eyes | Keep slacking for 3 s (setting), then get caught: sweat drop, back to work |
| Dozes off (eyes closed ~20 s — looking down does not count — and no typing for a minute) | Fall asleep too |
| Types or moves the mouse during a nap | Keep sleeping; only a click (pat / pinch) wakes them |
| Drinks (cup / bottle / glass, or a hand at the mouth with the head tilted back) | Drink too: a mug gives hot tea, anything else bubble tea. One full loop per sip |
| Smiles (about 1 s; with eye tracking, while looking at the pet) | Smile back with "^ ^" eyes for as long as the owner smiles |
| Eats (food at the mouth, or repeated hand-to-mouth) | Eat too: bowl / fork / spoon give cup noodles, anything else a drumstick |

- **Timings** are adjustable under Settings → Camera Presence → Timing.
- **Diagnostics:** a live "Camera sees: …" line in Settings shows what was detected.
- **Detection:** MediaPipe Tasks Vision (Face Landmarker, Hand Landmarker, EfficientDet-Lite0), running in WASM on the CPU about twice a second.
  - The models and the WASM runtime are bundled (`public/models/`, plus a Vite plugin that copies the WASM). There are no network requests.
- **Robustness:**
  - If the webcam rejects the requested video settings, the app falls back to looser ones.
  - Frozen or failed frames are skipped instead of counting as "nobody here".
  - The capture video stays visible at 1% opacity, so WebKit keeps delivering frames.
  - Thresholds adapt to the owner's normal open-eye score.
- **macOS:** adds `NSCameraUsageDescription` and a camera entitlement.
- **Code:** `src/presence/` (`presenceTracker.ts` pure logic, `cameraPresence.ts`, `status.ts`), with the pet's reactions in `src/main.ts`.

### 3. Eye tracking

- **Calibration:** **Settings → Camera Presence → Calibrate**. The pet hops to 8 spots across the screens (5 on the largest, 3 on another) while the owner looks at it, about 20 s.
- **Learning:** every click on the pet, and every drag to a new spot, adds a sample. The model is a small ridge regression from face-mesh features (head turn/tilt, iris position, face position and size) to screen points in logical desktop coordinates.
- **Stare at the bears for 3 s:**
  - If they're slacking, they're caught at once.
  - If they're working, they look back and smile (new "^ ^" eyes).
- **Boss mode (opt-in, off by default):** if the owner hasn't looked at them for 2 minutes (setting), they slack off even while the owner types, until stared back to work. Typing still counts as activity, so this never turns into a nap.
- **Native commands:** `pet_screen_geometry`, `move_pet_window`, `request_gaze_calibration`.

### Also

- Rust menu labels now match the frontend labels.
- An unescaped `&` in `Info.plist` is fixed.
- CI:
  - The A1 pixel check is rebaselined on the translation commit (on-canvas text changed on purpose).
  - The headless-Chrome startup wait is raised to 60 s (cold runners rebuild the font cache).
  - `check-desktop-ui` retries removing its temporary Chrome profile.

### Testing

- **Frontend:**
  - `npx tsc --noEmit`, `npm run build` and every Node check in CI, including the new `check-camera-presence.mjs` and `check-gaze.mjs` and upstream's `check-headphones.mjs`.
  - Pixel check: 604 frames, 0 diffs.
- **Rust:** `cargo test --locked` on Linux, 32 passed. CI also builds and tests on Windows and macOS.
- **Real hardware:** tested by the fork owner on a Mac with a webcam:
  - typing copy
  - slacking / caught
  - eyes closed
  - napping and click-to-wake
  - calibration
  - timings
- **Known limits:**
  - Webcam gaze is coarse, about a hand's width on screen.
  - Eating and drinking detection uses a general object detector plus hand position, so it can miss.

---

## 中文

### 概述

本次贡献基于最新的 `main`（含 AirPods Max 配饰），为 YIERBUBU 增加三项功能：

1. **中英文界面切换。**
2. **摄像头感知（测试版，默认关闭）：** 一二和布布通过摄像头观察主人并模仿：你工作它们就工作，你摸鱼它们也摸鱼，你吃喝它们也吃喝，你打盹它们也打盹。
3. **眼动追踪：** 无论桌宠放在哪块屏幕的哪个位置，它们都能察觉你在看它们。

所有处理都在本机完成，视频不会被录制、保存或上传。

### 1. 中英文切换

- **设置 → 外观 → 语言**，切换后所有窗口立即生效：桌宠、右键菜单、设置、更新窗口、托盘 / 程序坞 / Linux 右键菜单、窗口标题和错误提示。
- **首次启动跟随系统语言：** 中文系统显示中文，其他系统显示英文，因此原有的中文用户界面保持中文。
- **中文使用上游原有措辞。** 画布上的手绘文字随语言切换：下班 ↔ "Bye!"、摸鱼中… ↔ "Slacking…"、休息时间到 ↔ "BREAK"、粗现 ↔ "Pop!"、滋~ ↔ "Slurp~"、空格 ↔ "Space"。
- **像素一致：** 中文模式与上游 `785aa71` 的绘制逐像素一致，英文模式保持不变。
- **macOS 权限弹窗** 通过 `zh-Hans.lproj/InfoPlist.strings` 本地化，跟随系统语言。
- **代码：**
  - 前端：`src/i18n.ts`（`t()`、`translatePage()`），词典位于 `src/i18n/zh/`。
  - 原生：`src-tauri/src/i18n.rs`（`tr()`、`trf()`），并有测试确保每条原生文案都有中文。
- **已译为英文：** 代码注释、文档和测试数据。内部标识（`一二` / `布布`）保持不变，已保存的设置不受影响。

### 2. 摄像头感知（测试版，默认关闭）

在 **设置 → 摄像头感知** 中开启。

| 主人 | 一二和布布 |
| --- | --- |
| 敲键盘 / 用鼠标 | 跟着做。只要有键鼠输入就算你在场且清醒，不管摄像头怎么判断 |
| 坐着不工作（默认 60 秒） | 也开始摸鱼（转椅摸鱼 / 玩手机） |
| 拿起手机（手机入镜或低头看，且不打字） | 也掏出手机 |
| 闭眼或用手遮住眼睛（默认 3 秒） | 没人盯着：开始摸鱼 |
| 离开座位（约 12 秒） | 立刻摸鱼；约 3 分钟后趴桌睡觉 |
| 回来 / 睁开眼 | 继续摸鱼 3 秒（可设置），然后被抓包：冒汗、赶紧回去干活 |
| 打瞌睡（闭眼约 20 秒——低头看东西不算——且 1 分钟没打字） | 也跟着睡着 |
| 在它们睡觉时打字或动鼠标 | 继续睡；只有点击（揉头 / 捏脸）才能叫醒 |
| 喝东西（杯子 / 瓶子 / 玻璃杯，或手在嘴边且仰头） | 也喝：马克杯 → 热茶，其他 → 珍珠奶茶，每喝一口播放一整轮 |
| 微笑（约 1 秒；开启眼动追踪时需看着桌宠） | 用 "^ ^" 的眼睛对你微笑，你笑多久它们就笑多久 |
| 吃东西（食物在嘴边，或反复把手送到嘴边） | 也吃：碗 / 叉 / 勺 → 泡面，其他 → 鸡腿 |

- **时间设置：** 可在 设置 → 摄像头感知 → 时间设置 中调整。
- **诊断信息：** 设置中实时显示"摄像头看到：…"，方便排查检测结果。
- **识别：** 使用 MediaPipe Tasks Vision（Face Landmarker、Hand Landmarker、EfficientDet-Lite0），在 CPU 上以 WASM 运行，约每秒两次。
  - 模型和 WASM 运行时均随应用打包（`public/models/`，并由 Vite 插件复制 WASM），不发起任何网络请求。
- **稳健性：**
  - 摄像头不接受请求的视频参数时，会自动退回更宽松的设置。
  - 冻结或失败的画面会被跳过，而不会被当作"没人"。
  - 采集视频以 1% 不透明度保持可见，确保 WebKit 持续提供画面。
  - 判定阈值会自适应主人平时睁眼时的读数。
- **macOS：** 新增 `NSCameraUsageDescription` 和摄像头权限声明。
- **代码：** `src/presence/`（`presenceTracker.ts` 纯逻辑、`cameraPresence.ts`、`status.ts`），桌宠的反应逻辑在 `src/main.ts`。

### 3. 眼动追踪

- **校准：** **设置 → 摄像头感知 → 校准**。桌宠会在各屏幕间跳到 8 个位置（最大屏 5 个、另一块屏 3 个），你看着它即可，约 20 秒。
- **持续学习：** 每次点击桌宠、每次把它拖到新位置，都会追加一个样本。模型是一个小型岭回归，把面部网格特征（头部转动 / 俯仰、虹膜位置、脸的位置和大小）映射到逻辑桌面坐标中的屏幕点。
- **盯着它们 3 秒：**
  - 正在摸鱼时：立刻被抓包。
  - 正在工作时：抬头冲你微笑（新增 "^ ^" 眼睛）。
- **老板模式（需手动开启，默认关闭）：** 如果你 2 分钟（可设置）没看它们，即使你在打字它们也会摸鱼，直到你盯着它们，它们才回去干活。打字仍算作活动，所以不会因此睡着。
- **原生命令：** `pet_screen_geometry`、`move_pet_window`、`request_gaze_calibration`。

### 其他

- Rust 菜单文案已与前端保持一致。
- 修复了 `Info.plist` 中未转义的 `&`。
- CI：
  - A1 像素检查的基准改为翻译提交（画布文字是有意修改的）。
  - 无头 Chrome 启动等待时间提高到 60 秒（冷启动的 CI 机器需要重建字体缓存）。
  - `check-desktop-ui` 删除临时 Chrome 配置目录时会自动重试。

### 测试

- **前端：**
  - `npx tsc --noEmit`、`npm run build` 以及 CI 中的所有 Node 检查，包括新增的 `check-camera-presence.mjs`、`check-gaze.mjs` 和上游的 `check-headphones.mjs`。
  - 像素检查：604 帧，0 差异。
- **Rust：** Linux 上 `cargo test --locked` 通过 32 项；CI 也会在 Windows 和 macOS 上构建和测试。
- **真机测试：** fork 作者在 Mac + 摄像头上测试了：
  - 模仿打字
  - 摸鱼 / 被抓包
  - 闭眼
  - 打盹与点击唤醒
  - 校准
  - 时间设置
- **已知限制：**
  - 摄像头眼动追踪精度有限，约一个手掌宽。
  - 吃喝识别依靠通用物体检测和手部位置，可能会漏判。
