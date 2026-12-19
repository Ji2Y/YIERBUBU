# YIERBUBU Character Plugin and External Character Pack Plan

> Related: [Issue #19](https://github.com/RedIce007/YIERBUBU/issues/19) · For prior work see the [Memory Optimization and WebP Removal Plan](memory-optimization-plan.md). This file is maintained jointly by maintainers, contributors and later AI sessions. When taking over, read Section 1 and the handoff log at the end first, and backfill evidence each time you finish a verifiable task.

## 1. Handover Board

| Item | Current record |
| --- | --- |
| Updated / survey baseline | 2026-12-15 · `feat/character-plugins` · baseline `main` · [`aacfdcb`](https://github.com/RedIce007/YIERBUBU/commit/aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b) |
| Verified | Phases A–E, F2–F3 and Phase G (G1–G3) are all done. F1 now has three-platform CI workflows and full local runs: native Windows 11 `cargo check/build --locked` produces `yierbubu.exe` with zero warnings and `cargo test --locked` passes all 31 tests; all 11 frontend scripts under WSL HeadlessChrome (including the production-entry `desktop-main-vector-lifecycle`, the 340 px narrow window, F2 extreme stress, F3 author walkthrough, and G1–G3) and A1's 604 frames with 0 differences all pass |
| Progress | 21 of 22 items done (A0–A2, B1–B4, C1–C3, D1–D3, E1–E3, F2–F3, G1–G3). Only F1 remains: push to trigger the three-platform CI and sign off real-machine desktop interaction |
| **Next step** | **Push `feat/character-plugins` to trigger `.github/workflows/character-plugins.yml` (Ubuntu 22.04 / Windows / macOS)** and finish the real-machine desktop interaction check on all three platforms (Windows text scaling and tray, macOS hide/restore and menus, Ubuntu X11/Wayland sessions), backfill the CI links and real-machine records to tick F1, then merge and release per the [Release Guide](release-guide.md) |
| Current blockers | This machine has no macOS and no native Linux WebKitGTK/X11 desktop; the three-platform automated CI workflow is in place, and final sign-off awaits GitHub Actions and the matching real machines after the push |
| **Confirmed action rules** | **Only typing, mouse, sitting still and blinking are required.** Everything else has its trigger conditions and behavior defined by the author, who can register any kind of interaction, idle and random action, or none at all. Switching, entrance and exit complete immediately when no animation is registered, with no filler transition and no waiting |
| Plan status | The interfaces, file names, formats, limits and milestones below are all proposed designs and will be revised with prototype results. No release version, date or external compatibility is promised yet |

**Instruction that can be handed directly to the next AI session**

> Read the board, the relevant tasks and the latest handoff entry in `docs/character-plugin-plan.md`. First check the current HEAD, the working tree and the existing implementation, confirm dependencies, then continue from "Next step". Land the smallest runnable change by task number, run the matching acceptance, and keep failing samples. Update the task checkmarks, the board, the verification evidence and the next step. Keep anything not actually measured in a pending-verification state. On a blocker, record how to reproduce it first, then advance tasks that don't depend on it. Follow the work scope specified by the user this time and keep existing uncommitted changes.

### Phase Overview

| Phase | Tasks | Depends on | Demonstrable completion mark |
| --- | --- | --- | --- |
| A Current state and baseline | A0–A2 | None | Can replay the two bears in the same environment and detect a deliberately introduced difference |
| B Decoupling built-in characters | B1–B4 | A1; A2 needed for performance comparison | The built-in pack runs through the unified interface, with original art, timing and interaction unchanged |
| C External model prototype | C1–C3 | B1; B2, B3 needed for integration | The same program loads different data packs to add ear-tugging, idle and random actions, and a zero-registration pack still works |
| D Local install and storage | D1–D3 | C1; C3 needed to finalize the format | Can install, list, validate and uninstall; corruption or failure does not break existing config |
| E Desktop integration | E1–E3 | C3, D2, D3 | From importing in settings to restoring after restart, no source changes are needed |
| F Regression and delivery | F1–F3 | E1–E3 | Cross-platform verification is recorded, and an author can make and verify a pack independently |
| G Advanced actions | G1–G3 | F, advanced as needed | Can selectively extend deformation, props and paired handoffs |

**Phase boundaries**: At the end of B, the internal refactor can be merged on its own. At the end of C, contributors can be invited to try sample data packs. Only at the end of F is the basic import feature ready to release. G is scheduled separately and does not block the basic pack. Each phase is judged by the demo result in this section and the checks in Section 5.

## 2. Scope and Key Trade-offs

The target experience is: in settings the user picks a local `.ybpack`, first sees the character names, author, supported actions and compatibility hints, then enables one member. Right-click lets the pack's partner take over, a restart restores the choice, and the user can always switch back to Yier & Bubu. The main program ships only the built-in characters; test sample packs do not enter production resources.

The first version should treat **one pair of characters as one pack**. The app is responsible for keyboard & mouse input, the desktop window, action scheduling, time, interaction and Canvas 2D rendering. The built-in pack keeps using the existing TypeScript drawers, while external packs supply only constrained vector data. Both follow the same runtime interface and may use different drawing implementations. This preserves the precision of the built-in animation first and avoids converting thousands of lines of hand-made poses into a generic format in the first round.

| The first version must do | Evaluate later |
| --- | --- |
| Pack management supports two members, stable IDs, switching, restart restore and removal. Each member only needs to support typing, mouse feedback, sitting still and blinking | Single- or multi-member packs, cross-pack pairing, an online marketplace, auto-update, a visual editor |
| The built-in pack registers per existing behavior. External packs can customize hot areas, drag response, keyframes, idle and random triggers. Reminders, switching and exit are independent of animation | Complex multi-segment timelines, soft-body deformation, complex props, two-character high-five |
| Local offline import, parsing only the agreed data fields | Executing external JS, WASM, dynamic libraries or loading remote content is out of scope for this plan |

### Code Locations and Easy-to-Miss Points

These are the actual entry points at the survey baseline. Going forward, look them up mainly by symbol, and revise this table when files are split.

| Entry | Current coupling and refactor hints |
| --- | --- |
| `colors`, `Character`, `drawBearScene`, `HeadHitArea` in [bearScene.ts](../src/bearScene.ts) | The character type comes from the color table. Head shape, ears, bow tie, arms, chair and caches all depend on identity. Drawing and hit areas must come from the same frame transform |
| [keyboard.ts](../src/keyboard.ts), [keyProjection.ts](../src/keyProjection.ts), [mouse.ts](../src/mouse.ts) | Also check the keyboard palette and cache keys, projection and click effects. Use a host-provided device theme instead of the character name, so external IDs don't miss the palette |
| `render`, `drawFrame`, `selectCharacter`, `updateCharacterSwitch` in [main.ts](../src/main.ts) | Distinguish the current display from the user's target. Switching packs must handle gestures, in-flight handoffs, input, timers and `pet-preferences`, and keep the browser demo that runs without Tauri |
| `pickShortIdle`, `pickLongIdle`, `advanceRestReminder` in [main.ts](../src/main.ts) | Makeup and nose-picking are routed by name. Long idle, deep sleep, manual actions and reminders each have their own entry. Reminders directly start face rubbing and stretching, so changing only the menu would miss them |
| [cheekPinch.ts](../src/cheekPinch.ts), [stretch.ts](../src/stretch.ts), [makeup.ts](../src/makeup.ts), [idleActions.ts](../src/idleActions.ts) | They carry dedicated Bézier control points, ears, body outlines and partner colors. Ordinary paths can't simply reuse the bear's deformation algorithm |
| [characterSwitch.ts](../src/characterSwitch.ts), [switchPoses.ts](../src/switchPoses.ts), [exit.ts](../src/exit.ts), [exitPoses.ts](../src/exitPoses.ts) | The middle of the high-five is a paired composition. The built-in handoff is 4720 ms and the exit 2700 ms; keep the stop-frame cutoff times. After Rust emits `pet-exit` it waits 2850 ms before quitting |
| [desktop.rs](../src-tauri/src/desktop.rs), [main.rs](../src-tauri/src/main.rs), [desktopApi.ts](../src/desktopApi.ts) | Rust enums, `other()`, `Preferences`, `PreferenceChange`, events and the native menu are interlinked. Watch for `Copy` assumptions and the fallback to a whole default set when `desktop.json` fails to deserialize |
| [settings.html](../settings.html), [settings.ts](../src/settings.ts), [index.html](../index.html), [petMenu.ts](../src/petMenu.ts), [petMenu.css](../src/petMenu.css) | Radio values, menu titles, and action and color bindings are tied to character names. Windows/macOS use the custom menu, Linux the native Rust menu. Also check the initial text and accessibility hints of [pet-menu.html](../pet-menu.html) |

## 3. Runtime Interface and Character Pack Draft

### 3.1 Responsibility Split

Add files step by step per the table below. Hook in at the call boundary first, to avoid large file moves breaking the pixel-comparison scripts.

| Proposed location | Responsibility |
| --- | --- |
| `src/characters/types.ts` | Pure types defining stable identity, character summary, action capabilities, frame input and hit results. The settings page references this and does not import drawing modules |
| `src/characters/runtime.ts` | Current pack, member lookup, switching and disposal. Caches are distinguished per pack instance, and installing new content under the same ID must also invalidate them |
| `src/characters/builtin/` | Maps built-in member IDs to the existing Yier and Bubu drawers, wrapping the dedicated actions and the paired handoff |
| `src/characters/vector/` | Compiles a validated model into static paths, anchors, layers and action capabilities, updating only pose parameters per frame |
| `src/characters/actions.ts` | Indexes actions by member and trigger type. Manages gesture matching, menus, idle conditions, random weights, reminders and entrance/exit, and looks up switching animations by direction |
| `src/characters/behavior.ts` | Interprets the parameter mappings and keyframes declared by the character pack, outputs layer transforms, and handles release, interruption and recovery. It does not branch on action names |
| `src-tauri/src/character_packs/` | Accepts local files, restricted reads, data validation, install directory and index, selection persistence, and error codes. Registers the needed commands through [main.rs](../src-tauri/src/main.rs) |

Fix the following semantics first; the actual signatures converge in B1 based on the existing drawing parameters.

```ts
type CharacterRef = { packId: string, memberId: string }
type ActionRegistration = { id: string, label?: string, triggers: readonly Trigger[], behavior: Behavior }
type MemberInfo = { id: string, name: string, actions?: readonly ActionRegistration[] }
type Handoff = { from: string, to: string, behavior: Behavior }

interface PackRuntime {
  id: string
  members: readonly [MemberInfo, MemberInfo]
  drawMember(ctx: CanvasRenderingContext2D, frame: MemberFrame): readonly HitRegion[]
  handoffs?: readonly Handoff[]
  dispose(): void
}
```

- `id` is named by the author within the member. `Trigger` describes the trigger type and parameters, such as hit area and gesture, menu text, random weight or an entrance event. `Behavior` describes how an action responds to input, changes over time and ends; the external format is in 3.4. `HitRegion` consists of an arbitrary region ID, a path and a transform, and may be an empty list. The original `HeadHitArea` stays only inside the built-in adapter. The host constrains trigger types and the drawing data format; action names need not be listed in a global enum in advance. `MemberFrame` supplies drawing inputs such as member, time, keyboard & mouse targets and layout.
- Drawers may call the shared desk, chair, keyboard and mouse drawing functions, preserving the front/back occlusion of paws and the desk edge. The main loop keeps managing frame rate, stop-frames, interruption and exit. Switching only looks up the handoff registration for the current direction. On a miss, it draws the target member directly, without chaining the old member's exit and the new member's entrance.
- Character identity is a pair, and display names may repeat or be renamed. The built-in ID `builtin.yierbubu` and members `yier`, `bubu` are reserved. The UI may keep the product name "Yier & Bubu", but business branches must not choose a drawer by display text.

### 3.2 External Format v1 Draft

`.ybpack` uses a ZIP container whose root is fixed to `manifest.json`, `characters/a.json`, `characters/b.json`, plus an optional plain-text `LICENSE.txt`. If an image preview is needed, the main window generates a thumbnail from the base model. Read the summary before import; the full model is compiled only when trial-drawn in the main window or enabled. The example below contains only the manifest; C1 will add a complete loadable sample pack.

```json
{
  "apiVersion": 1,
  "id": "example.sprouts",
  "name": "Sprout Pals",
  "version": "1.0.0",
  "author": "Example",
  "members": [
    { "id": "leaf", "name": "Leaf", "model": "characters/a.json" },
    { "id": "bud", "name": "Bud", "model": "characters/b.json" }
  ]
}
```

| Model field draft | Minimum constraint | Acceptance method |
| --- | --- | --- |
| `viewBox`, `seat`, `scale` | Local coordinates, a seated anchor and a finite positive scale. Mapped uniformly to the existing 600 × 500 scene | The same character does not drift across the 87/98/104/108-key layouts and in both facing directions |
| `palette`, `layers` | Colors limited to agreed hex values. The author defines layer IDs, order and transform origins, drawn according to occlusion with the desk and arms. Paths are arrays of absolute commands with numeric parameters; v1 accepts only M/L/Q/C/Z | The two samples have different silhouettes, facial features, colors and decorations. Reject undefined references, wrong parameter counts, empty outlines and out-of-range coordinates |
| `anchors`, `arms` | Left and right shoulders, eyes, local palm origin, arm width and reachable range. The paw uses the model outline, and the forearm is generated by the engine from the shoulder to the target | Arms don't break under extreme keys, combos, left/right mouse buttons and movement, and the palm matches the target. Out-of-range targets get a limited stretch or a clear validation message |
| `hitAreas` (optional) | Supplies paths only for areas with registered gestures, using the drawing transform. With no gestures, no character interaction areas are needed | Any named area can take part in hit testing, e.g. ear tip, tail, hat brim. Areas follow the transform of the layer they belong to |
| `members[].actions`, `handoffs` (both optional) | See 3.3. Omitting is equivalent to an empty array. Only the entries actually declared are validated | The zero-registration list above is valid. When a declared entry references invalid data, report the corresponding field, and never auto-bind another action |

C1 produces a format specification with positive and negative samples for authors. Rust and the frontend share the validation cases; import is governed by Rust validation, and the frontend handles trial-drawing of the geometry. Format changes update the versioning policy, sample packs and tests together. Fields are not frozen until C3 passes.

### 3.3 Registering Actions on Demand

**Each member only needs the four base capabilities: typing, mouse, sitting still and blinking.** Mouse means the pet's feedback to the user moving the mouse and pressing and releasing buttons. Touching the head or pinching cheeks with the pointer are optional character interactions, independent of it. A member with no optional actions registered can still be fully installed, enabled and used.

The registry starts from an empty set. "Interaction 1, interaction 2, idle 1, random 1" only indicates categories and counts. Each category may have zero to many entries, with no reserved numbers, body parts or action names. The author defines each entry's trigger conditions and concrete behavior, and the same behavior can also be bound to multiple entry points. Entry points, hot areas or scheduled tasks are created only for trigger types that are actually registered.

| Trigger scenario | When registered | When not registered |
| --- | --- | --- |
| Pointer gesture | Triggered by click, long press, drag and other gestures on the areas the author specifies, e.g. dragging an ear tip to tug the ear, clicking the tail to wag it | No character hit testing, the gesture is not captured, and no interaction cursor or hint is shown. Dragging the window and opening the right-click menu still work |
| Interaction menu | Generated from the menu items registered for the current member, with custom names and counts | The item is not shown. With no menu actions at all, the interaction submenu is removed |
| Idle `idle` | After conditions set by the author such as inactivity duration are met, entered in the agreed order or priority, with loop and wake-up conditions configurable | Keeps the base sitting and blinking and starts no idle task |
| Random `random` | Drawn from the currently eligible actions by the author's attempt interval, probability, weight and cooldown, and can be independent of long idle | Starts no random task. When the candidates are empty or nothing is drawn, the current state is kept |
| Rest reminder | The prompt and buttons are controlled by the app. The registry is queried at reminder start and at confirmation, e.g. face rubbing, stretching | Only runs the prompt, click, timeout and next timing, skipping unregistered animations. No need to enter the face-rubbing state |
| Switching | Exactly matches the departing and target members and plays the registered handoff animation | Switches directly once the target is ready, with no fade and no waiting for a handoff duration. Cross-pack switching is also direct |
| Entrance | Plays the animation registered for that member only on the entrance event | Shows the character directly on the first frame and accepts input immediately |
| Exit | Plays the animation registered for that member, then quits, with the host as a fallback for abnormal timeouts | Disappears directly and quits normally. When quitting while hidden, the window is not shown again and the original 2850 ms is not waited |

For example, Leaf registers only head-touching, while Bud registers cheek-pinching and face-rubbing in the menu. After switching within the same pack, Leaf's head-touch hot area must disappear. Bud responds only to the cheek-pinch gesture, and face-rubbing is not automatically added to gestures, idle or reminders. If only a "Leaf → Bud" handoff animation is registered, the reverse switch completes immediately, even when both members have their own entrance and exit animations.

The implementation must also check the following boundaries.

- The built-in pack also explicitly registers the existing actions, keeping their own trigger conditions and timing. External members do not inherit built-in actions. Undeclared actions need no placeholder file, empty function or off switch.
- On switching, revoke the old member's gestures, menus, timers and unfinished requests. Re-check the member and registration version on late events. The Rust native menu and the frontend use the same validated summary and may dispatch by action ID, avoiding adding enum branches per action.
- When there is no animation, skip the corresponding animation state, input lock and wait timer. Update the entrance, handoff and exit states in [main.ts](../src/main.ts) accordingly, as well as the logic in [desktop.rs](../src-tauri/src/desktop.rs) that shows the window before exit and waits a fixed time. Normal config saving and resource cleanup must still run.

### 3.4 Action Behavior Defined by the Character Pack

The host provides input events, timing, hit testing, layer transforms, keyframe interpolation and an interruption mechanism. The character pack combines these capabilities into actions. **For acceptance, fix the main program build and show that the author can create behavior that did not exist before by changing only the data inside the pack.** Merely renaming, re-skinning or toggling built-in actions does not pass this item.

Below is an example `actions` snippet for one member, assuming the model has defined an ear-tip hot area `tip`, an `ear` layer with the ear root as origin, and a `tail` layer. All three IDs are named by the author, and renaming them does not affect behavior.

```json
{
  "actions": [
    {
      "id": "tug", "label": "Tug Ear",
      "triggers": [{ "type": "pointer", "area": "tip", "gesture": "drag" }],
      "behavior": {
        "bindings": [
          { "input": "drag.dy", "range": [-40, 0], "target": "ear.scaleY", "values": [1.35, 1] },
          { "input": "drag.dx", "range": [-30, 30], "target": "ear.rotationDeg", "values": [-18, 18] }
        ],
        "release": { "durationMs": 240, "easing": "spring" }
      }
    },
    {
      "id": "sway", "label": "Sway Tail",
      "triggers": [{ "type": "idle", "afterMs": 60000 }],
      "behavior": { "target": "tail.rotationDeg", "keyframes": [[0, 0], [600, 15], [1200, 0]], "loop": true }
    },
    {
      "id": "flick", "label": "Twitch Ear",
      "triggers": [{ "type": "random", "intervalMs": 15000, "chance": 0.2, "weight": 1, "cooldownMs": 45000 }],
      "behavior": { "target": "ear.rotationDeg", "keyframes": [[0, 0], [80, -12], [160, 0]] }
    }
  ]
}
```

- **Pointer-driven**. On press, hit the hot area by layer order, locking the gesture and its starting coordinate system for this interaction. Drag distance is computed in model units, clamped to the endpoint outside the range and linearly interpolated inside it. Dragging up 20 units and right 15 units gives the ear a vertical scale of 1.175 and a rotation of 9°. After release, it springs back as defined. Release is still possible after dragging out of the hot area, and capture cancellation, focus loss or switching clears the transform and pointer state.
- **Time-driven**. Keyframes are `[milliseconds, property value]` relative to the action start. In the example, tail swaying starts after a full minute of inactivity and exits the loop when input resumes. Random actions are timed independently. It is recommended that each round first filter by conditions and cooldown, then roll the probability, and pick one of the several hits by weight. Automatic action contention pauses during a gesture, and old state is cleared after an interruption.
- **Capability boundary**. Every target must reference a layer that exists in the model and a property supported by the host. Validate time order, interpolation range, and loop and cancel conditions. v1 does not execute pack scripts. When a new action can be described with existing inputs and transforms, only the pack needs to change; when it needs a brand-new input source or deformation algorithm, extend the generic capability and declare format compatibility.

## 4. Storage, Migration and Switching

### 4.1 Compatibility with Existing Users

1. Add a separate optional selection record `characterSelection = { packId, memberId }`, ideally in `SavedSettings`, keeping the old `preferences.character` as the last built-in member. That way the existing `Copy` usage of `Preferences` can be migrated gradually. Name the serialized fields explicitly, and carry the selection record separately in the frontend snapshot.
2. When an old file has only "Yier" or "Bubu", map it to the matching built-in member. When both fields exist, prefer the valid new selection. When switching to the built-in pack, sync the old field, and never write an external member ID into the old enum. Parse the new field with its own fault tolerance, so an abnormal value doesn't make `SettingsFile::load` drop the scale, position, click-through, update and reminder config.
3. When the pack is deleted by hand, the file is corrupted or the version is incompatible, restore the last built-in member at startup and show the specific reason. Repairing the selection updates only the related fields. Restart, restoring visibility and menu rebuilds can all re-read the same committed snapshot.
4. The old `pet-preferences` call `selectCharacter(payload.character)` needs to change as well. Changing opacity, keyboard or reminders must not reset an external selection to the old character. Check the ordering between the delayed-save task and immediate saves, and keep the last successful state when a disk write fails.

### 4.2 Separating Install from Enable

Use `character-packs/` under the app data directory, kept apart from `desktop.json` in the config directory. Persist only normalized data or validated copies of packs. The frontend requests data by ID through restricted commands and never receives arbitrary disk paths.

| Operation | Normal path | Failure and recovery |
| --- | --- | --- |
| Select / install | Settings window requests the native picker → restricted read → validate → write to a temp file in the same directory → register on completion | Cancelling has no side effects. A duplicate ID is rejected in the first version rather than overwritten, with a hint to switch away and uninstall first. Invalid packs do not appear in the installed list |
| Enable | Main window fetches candidate data → builds paths and trial-draws → checks the request sequence number → backend saves the selection → notifies all windows → releases the old instance | If preparation or the disk write fails, keep the old pack. If the save succeeded but the broadcast was lost, re-fetch the snapshot to realign, so frontend and backend don't diverge for long |
| Switch member | Look up the partner only within the enabled pack, sharing the selection entry between settings and right-click | During a handoff, repeated clicks keep only the last target. Stale async results must not overwrite the new selection |
| Uninstall | First switch away from the current pack and confirm success, then remove the specified copy per the install record | Uninstalling the built-in pack is forbidden. If deletion fails, keep a recoverable state. Never delete the user's original imported file |
| Startup / restore from hidden | Subscribe to changes first, then read the snapshot, deduplicating by version number. While the main window is suspended, the backend only records the pending target, and the settings page shows "Takes effect after the pet is shown". After becoming visible, trial-draw and commit | While hidden, don't wait for the suspended window to respond and don't rewrite the persisted selection early. Clear the pending target when it is cancelled, uninstalled or the app quits |

Use a monotonically increasing request sequence number and a committed version number. The settings page issues the request, the main window is the only window that creates render instances, and Rust does the final validation and persistence. Before committing, check that the target still exists and the request is still valid. Exit takes priority over pack switching. On switching, end gestures, clear old projections and click effects, cancel expired timers, empty old hit areas and release associated caches. Keep the old resources needed for display only while a registered handoff animation plays; otherwise switch directly and release.

### 4.3 Import Validation and Resource Budget

- Accept only the agreed file names and structure. Check each entry's type, duplicate names, post-normalization conflicts, paths and actual bytes read. Reject absolute paths, cross-directory references, links, nested archives and undeclared files. Prefer reading whitelisted entries directly, avoiding writing to disk by in-pack path.
- Suggested initial trial limits: archive 4 MiB, total decompressed 16 MiB, manifest 64 KiB, 128 layers per member and 20,000 path commands. Limit strings, JSON depth, numeric ranges and drawing complexity. Calibrate with the C3 samples and F2 stress tests; do not treat them as final standards before verification.
- Reserve the `builtin.` namespace. IDs are limited to a short ASCII character set with no path segments, and the install directory is assigned by the program. Names and authors are displayed as plain text. The model parses only the defined data and never inserts HTML, SVG documents or CSS directly, nor executes scripts.
- The installed list reads only summaries. Static `Path2D` objects are reused per pack instance, and re-parsing the manifest every frame is forbidden. On enabling, the old and candidate packs may briefly coexist, and any extra references are released whether it finishes or fails. Built-in module constants are measured separately; calling `dispose()` is not treated as equivalent to reclaimed memory.

## 5. Checklist of Tasks

Each item keeps one stable number. A checkmark means the change exists and the matching acceptance has evidence. In-progress, awaiting other platforms and blocked items all stay unchecked, with a note in the handoff log. Newly discovered work gets sub-items such as B2.1, without renumbering older ones.

### A · Build a repeatable comparison first

- [x] **A0 Inventory of the current state**. Checked #19, WebP removal progress, character dependencies and existing scripts. Ran a clean frontend build and the frame-rate scheduling check; results are in Section 8.
- [x] **A1 Fix the picture, hit and timing baselines**. Added [check-character-rendering.mjs](../scripts/check-character-rendering.mjs), which compares reference and current `src/` by Git SHA or directory, with DPR=1, viewport, random seed and timers fixed. It covers V1 (4 widths × 2 characters × 4 layouts × 2 facings × 4 poses = 256 frames) and V2 (entrance, two-way handoff and stop-frame boundaries, exit with all #3–#23 poses and stop-frame boundaries, head rubbing, 8-direction cheek pinch, face rubbing and rest reminder, stretching, slacking off, all desktop idle and props = 348 frames), 604 frames in total, with 274 hit-area sets / 103,572 probes and 154 timing checks. Self-comparison has zero differences, `--self-test` verified that color, hit-area and handoff stop-frame perturbations are all detected and the recovery passes, and on failure it automatically outputs `reference.png`, `current.png`, `diff.png` and `failure.json`.
- [x] **A2 Establish the resource baseline**. Added [measure-resource-baseline.mjs](../scripts/measure-resource-baseline.mjs), pinned to Linux x86_64 WSL + HeadlessChrome/156.0.0.0 (production Vite build in browser preview mode). It completed 3 rounds of cold start, sitting still, continuous typing, two-way handoff, 10 hide/restore cycles and idle fall-back sampling, recording process-tree RSS, CDP JSHeap/DOM/event listeners/timers and per-frame cost p50/p95/max fluctuation ranges (see Section 8; the native Tauri/WebView process measurements are left for the matching desktop platforms to collect in F1/F2).

**A1 reference baseline note**: After the original survey baseline `928c139`, `main` merged PR #43 animation optimizations and fixes (`aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b`), so the A1 reference SHA has been updated to `aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b`. The script accepts `--ref <sha>` directly and automatically exports a read-only reference copy via `git archive`, with no need to switch the working tree manually.

### B · Let the built-in characters pass through the unified interface first

- [x] **B1 Identity and catalog**. Added the pure-type [types.ts](../src/characters/types.ts) (zero runtime output, no dependency on drawing modules), the identity and catalog utility [catalog.ts](../src/characters/catalog.ts), the built-in catalog and legacy-value conversion [builtin/catalog.ts](../src/characters/builtin/catalog.ts), and the unit test [check-character-catalog.mjs](../scripts/check-character-catalog.mjs). It covers the built-in catalog, swapping twice returning to origin, same name with different IDs, invalid IDs, the same member ID across packs, external members never written back to the old enum, and fallback decisions; the existing on-disk format and drawing entry points are unchanged.
- [x] **B2 Drawing boundary**. Added the device theme [deviceTheme.ts](../src/characters/deviceTheme.ts), the runtime host [runtime.ts](../src/characters/runtime.ts) and the built-in adapter [builtin/runtime.ts](../src/characters/builtin/runtime.ts). [keyboard.ts](../src/keyboard.ts) and [keyProjection.ts](../src/keyProjection.ts) now consume `DeviceTheme` and cache by theme key; every `drawFrame` branch in [main.ts](../src/main.ts) plus `HitRegion[]` hit testing, mouse click effects, key projection and layer release are hooked into `CharacterRuntimeHost`. Verified with `check-character-rendering.mjs --ref aacfdcb --mode full --via-runtime`: 604 frames, 274 hit sets and 154 timing checks with 0 differences.
- [x] **B3 Action registration and timing**. Added [actions.ts](../src/characters/actions.ts) (`ActionRegistry`, indexer and capability summary) and the DOM-independent built-in action declarations [builtin/actions.ts](../src/characters/builtin/actions.ts), and hooked the gestures, menu interactions, idle, random actions, entrance, handoff and exit of [main.ts](../src/main.ts) into the registry. The unit test [check-character-actions.mjs](../scripts/check-character-actions.mjs) uses a mock clock and a fixed random sequence to cover empty registration, partial registration, the 8 entrance/exit/handoff combinations and one-way handoff, independent idle/random and cooldown, version invalidation against late events, and built-in exclusivity/weight/stop-frame equivalence.
- [x] **B4 Decoupling review**. Searched the whole repo's `src/` for character names and `isBubu` references: `src/characters/{catalog,runtime,actions}.ts`, `keyboard.ts`, `keyProjection.ts` and `mouse.ts` have zero references; the other places allowed to keep them are recorded in Section 8. Completed the full A1 run for Phase B (`--via-runtime`, 604 frames with 0 differences) and 3 rounds of A2 resource re-measurement (no frame-cost regression, no leaks).

### C · Get a data sample pack working end to end in the browser demo first

- [x] **C1 Specification and samples**. Added [character-pack-format.md](character-pack-format.md), the machine-readable validator [schema.ts](../src/characters/vector/schema.ts) and `tests/fixtures/character-packs/` (the original "Sprout Pals" `sprouts-full`, the data-only variant `sprouts-variant`, zero-registration `zero-registration-omitted` / `zero-registration-empty`, per-member independent registration `partial-members`, and 13 negative samples under `invalid/` with `expected.json` expected error codes and field paths). The unit test [check-character-pack-format.mjs](../scripts/check-character-pack-format.mjs) passes and verifies that production `src/` has zero references to test assets.
- [x] **C2 Compilation and drawing**. Added the behavior interpreter [behavior.ts](../src/characters/behavior.ts) (pointer parameter mapping / endpoint clamping, spring/easeOut/linear rebound, single/multi-track keyframes and loops, gesture preemption and interruption cleanup), the vector compiler [compiler.ts](../src/characters/vector/compiler.ts) (compile `Path2D` once, map coordinates to the `600×500` seated anchor, bucket layers) and the runtime adapter [vector/runtime.ts](../src/characters/vector/runtime.ts) (shared keyboard & mouse drawing and occlusion, blinking/gaze, shoulder-palm limited stretch without breaking the arm, output `HitRegion[]` per registration). The unit test [check-character-behavior.mjs](../scripts/check-character-behavior.mjs) and browser acceptance pass.
- [x] **C3 Full trial**. Added the headless Chromium E2E script [check-vector-pack-runtime.mjs](../scripts/check-vector-pack-runtime.mjs), which on the **same compiled output** runs the whole chain "built-in (Yier) → Leaf → Bud → built-in (Yier)" and 8 acceptance groups: covering 4 layouts × both facings with no seated drift / typing / mouse / blinking / hide-restore, V3 zero registration (omitted and empty array), V3a per-member independent registration and protection against late events, V3b one-way handoff and direct cut, V3c the exact values of the 3.4 ear-tug (`scaleY=1.175`, `rotationDeg=9°`) plus swapping in `sprouts-variant` without code changes, moving the hot area to `tail_tip`, and V3d custom idle tail-swaying and random ear-twitching with cooldown interruption; it asserts 0 bear-drawer calls while an external pack is active, returning to built-in is pixel-identical, and A1's full 604 frames have 0 differences.

### D · Desktop install, validation and migration of old settings

- [x] **D1 Restricted reads**. Added [validator.rs](../src-tauri/src/character_packs/validator.rs) and [archive.rs](../src-tauri/src/character_packs/archive.rs), introduced `zip = 9.9.0` (`deflate`) and synced `Cargo.lock`. Implemented a 4 MiB archive limit, a 16 MiB measured decompressed-byte limit, a 64 KiB manifest limit, whitelisted paths with traversal / symlink / case-collision / nested-archive protection, and 25 stable error codes with field paths exactly matching the TS side. Rust unit tests consume all 5 positive and 13 negative sample packs under `tests/fixtures/character-packs/` directly and verify that ZIP bombs, traversal, symlinks and corrupted archives are all blocked.
- [x] **D2 Install directory and commands**. Added [store.rs](../src-tauri/src/character_packs/store.rs) and the cross-platform native picker [picker.rs](../src-tauri/src/character_packs/picker.rs) (Windows `IFileOpenDialog`, macOS `osascript`, Linux `zenity`/`kdialog`), which manage installed copies and `index.json` under `<app_data_dir>/character-packs/` (temp writes in the same directory, cleanup of leftover `.tmp-*` at startup, rejecting duplicate-ID overwrites, rejecting uninstall of the built-in or currently enabled pack, never touching the user's source files, revalidating by ID on load). Registered 6 window-authenticated commands in [desktop.rs](../src-tauri/src/desktop.rs) and [main.rs](../src-tauri/src/main.rs) (`pick_character_pack_file`, `list_character_packs`, `install_character_pack`, `uninstall_character_pack`, `load_character_pack`, `set_character_selection`).
- [x] **D3 Selection migration and fallback**. Added the fault-tolerant deserialization field `characterSelection` (`RawSelectionField`) to `SavedSettings` in [desktop.rs](../src-tauri/src/desktop.rs), kept `preferences.character` (`Copy`) as the last-built-in-member fallback, and updated the camelCase contract of `PetSettings` and [desktopApi.ts](../src/desktopApi.ts) in sync (`characterSelection`, `selectionVersion`, `selectionFallbackReason`). Rust unit tests cover upgrading an old Bubu config, an abnormal `characterSelection` fully preserving the other preferences and window position, a valid external selection round-tripping across restart, fallback on a missing or uninstalled pack, and rollback on disk-write failure.

### E · User entry points and cross-window state

- [x] **E1 Enable transaction**. Added [activation.ts](../src/characters/activation.ts) (`ActivationCoordinator`: dedup by monotonically increasing request sequence number, offscreen trial-draw before the persistent commit, rollback on failure and release of the candidate pack, a hidden window parking the pending enable target and flushing on restore, uninstall cancelling a pending target, realigning to the snapshot after a lost broadcast, exit taking priority), and wired `request_character_selection` and `confirm_pet_exit` through [main.ts](../src/main.ts), [desktopApi.ts](../src/desktopApi.ts), [desktop.rs](../src-tauri/src/desktop.rs) and [main.rs](../src-tauri/src/main.rs); on the Rust side, when there is no exit animation it skips showing the window and the fixed 2850 ms wait, and when there is one it races the completion signal against a 2850 ms cap with `tokio::time::timeout`; it also protects `pet-preferences` changes from switching an enabled external pack back. The unit test [check-activation-transactions.mjs](../scripts/check-activation-transactions.mjs) and the Rust locking unit tests all pass.
- [x] **E2 Settings and browser mode**. Updated [settings.html](../settings.html), [settings.css](../src/settings.css) and [settings.ts](../src/settings.ts), adding `#character-packs-panel` (auto-hidden without Tauri, keeping the built-in preview and the two-character quick switch), supporting local `.ybpack` import, telling same-named members apart by `(packId, memberId)`, plain-text rendering against injection, capability tags, quick switch back to built-in, uninstall protection while in use, `role="status"` announcements for status/fallback/errors, and long-name ellipsis in a narrow window (360 px) without horizontal overflow. The production build passed real runs in HeadlessChrome via [check-desktop-ui.mjs](../scripts/check-desktop-ui.mjs), and the settings page bundle stays lightweight (zero Canvas drawing imports).
- [x] **E3 Menus and input**. Updated [desktop.rs](../src-tauri/src/desktop.rs), [pet-menu.html](../pet-menu.html), [petMenu.css](../src/petMenu.css) and [petMenu.ts](../src/petMenu.ts): the generic `SwitchCharacter` partner switch is independent of the handoff animation; `InteractAction { action_id, selection_version }` blocks stale-pack events by version check; `PetMenuState` delivers `theme`, `switchLabel` and `menuActions`; the custom menu and the Linux native menu (dynamically rebuilt via `Mutex<Option<ContextMenu>>`) hide the empty interaction submenu and shrink the layout size when there are zero actions, and render and trigger dynamically when custom actions exist; [check-desktop-ui.mjs](../scripts/check-desktop-ui.mjs) verified the three layout tiers of the custom menu, no clipping at 150% font scaling, and that changing opacity/keyboard layout does not overwrite external state (real-machine text scaling for the native Linux GTK menu and Windows WebView2 is left for the F1 platform regression).

### F · Acceptance and community delivery

- [ ] **F1 Platform regression**. Run the Section 6 cases and fill in the tested platform, commit, logs or CI links. On failure, record a minimal repro. Blocking issues include startup failure, config loss, a stuck switch, out-of-bounds reads/writes, characters drawn in the wrong place and sustained idle spinning. (*In progress: V1–V5, V6 browser mode and V7 automated stress were completed on WSL `linux-x64` HeadlessChrome/156 + native Windows 11 `cargo check/test --locked`, see Section 8; tick after Windows WebView2 real-machine interaction, macOS WKWebView and Ubuntu X11/Wayland CI are verified.*)
- [x] **F2 Performance and fault recovery**. Completed the A2 production-build 3-round re-measurement (no performance regression, 0 frames when sitting/idle, stable Heap at `1.96 MiB`), and added [check-pack-stress-and-recovery.mjs](../scripts/check-pack-stress-and-recovery.mjs), which measures extreme valid models (128 layers / 19,848 path commands per member: compile `9.5–12.4 ms`, 48-frame drawing p50 `4.9–5.4 ms` / p95 `8.0–8.3 ms`) and 50 consecutive pack swaps (`dispose` `52/52`, post-GC Heap growth from #10→#50 only `+0.163 MiB`, DOM constant at `12` / listeners at `0`, 0 pixel differences after switching back to built-in); on the Rust side, new unit tests verify cleanup of leftovers from an interrupted install, installing an extreme valid `.ybpack` archive, and restart fallback when the currently active pack is corrupted on disk (fully preserving other settings and healthy packs).
- [x] **F3 Author and user docs**. Provided a copyable original sample pack [examples/character-packs/sprouts-starter/](../examples/character-packs/sprouts-starter/) (with `LICENSE.txt`), the offline validation and packing CLI [ybpack.mjs](../scripts/ybpack.mjs) with zero new dependencies (`npm run ybpack:validate` / `npm run ybpack:pack`), and the full tutorial [character-pack-guide.md](character-pack-guide.md) (user import/switch/upgrade/uninstall, diagrams of the coordinate system and occlusion, tutorials for custom gestures/idle/random/menus/handoffs, and error-code troubleshooting), cross-linked from [README.md](../README.md) and [character-pack-format.md](character-pack-format.md); [check-author-walkthrough.mjs](../scripts/check-author-walkthrough.mjs) and Rust `installs_starter_example_pack_with_license_and_completes_lifecycle` completed a full-lifecycle drill of fresh-directory copy → rename and reshape the outline → validate and pack → negative-case blocking → browser rendering and storage, and `src/` has zero references to `examples/`.

### G · Optional action extensions

- [x] **G1 Advanced deformation**. Added layer-local control points `deformers[]` (`<layerId>.deform.<id>.dx|dy`) and topology-paired path interpolation `morphTargets` (`<layerId>.morph.<name>`; unpaired ones report `ERR_MORPH_TOPOLOGY_MISMATCH`) in [schema.ts](../src/characters/vector/schema.ts), [behavior.ts](../src/characters/behavior.ts), [compiler.ts](../src/characters/vector/compiler.ts), [runtime.ts](../src/characters/vector/runtime.ts) and Rust [validator.rs](../src-tauri/src/character_packs/validator.rs); when inactive it reuses the static `Path2D` with zero allocation, and members with no registration get zero gesture hot areas. [check-stage-g-extensions.mjs](../scripts/check-stage-g-extensions.mjs) verified 8-direction pulls (8 distinct outlines), interpolation and spring rebound (0-pixel return difference), and the Rust unit tests pass.
- [x] **G2 Props and dedicated actions**. Added `anchors.mouth` / `anchors.custom`, `props[]` (supporting the `behindDesk`/`front`/`overlay` occlusion buckets and the `seat`/`mouth`/`leftHand`/`rightHand`/custom anchors), `prop.<id>.*` and the `hand.<left|right>.x|y|blend` data-driven targets; [check-stage-g-extensions.mjs](../scripts/check-stage-g-extensions.mjs) verified holding a cup to drink tea (hand lifting toward the mouth, overlay occlusion, and early interruption instantly hiding and resetting) and adding a second dedicated prop action (putting on glasses) with zero changes to the generic scheduling branches.
- [x] **G3 Entrance/exit and handoff animation extensions**. Added optional budget fields for timelines/handoffs `durationMs` (≤10 s), `maxFrames` (≤600, low-power stepping), `holdIntervals` (drives `transitionHoldUntil` stop-frames) and `mirrorOnFlip` (mirror when facing flips), and `handoffs[]` supports `partnerBehavior` for two-way paired same-frame composition; Rust [desktop.rs](../src-tauri/src/desktop.rs) dynamically computes the exit wait timeout from the `exit` `durationMs` declared by the external member (with no exit it still quits immediately). [check-stage-g-extensions.mjs](../scripts/check-stage-g-extensions.mjs) and Rust unit tests verified two-way paired handoff, mirroring, stop-frames, low-power quantization, rejection of over-limit values, and full backward compatibility of all 5 v1 sample packs.

## 6. Acceptance Matrix and Reproducible Commands

The table below is the planned test set. Each task records the case numbers it ran and their coverage. Built-in drawing changes are compared before and after with the same engine, size and input; baselines are built separately per platform, so anti-aliasing differences between WebViews aren't mistaken for refactor regressions.

| No. | Input or operation | Pass condition |
| --- | --- | --- |
| V1 Base picture | Yier and Bubu, canvas widths 337, 600, 672, 1008, four keyboard layouts, both facings. Sitting still, edge keys, key combos, mouse movement and left/right buttons | Reference and new frame RGBA are identical, with keycaps, palms, chair, projection and front/back occlusion correct. Day to day, run representative combinations first and record the full coverage count at phase acceptance |
| V2 Actions and hits | Entrance, two-way handoff, exit, head rubbing, 8-direction cheek pinch, face rubbing, stretching, slacking off, phone, sleep, tea, milk tea, instant noodles, drumstick, whistling, makeup, nose-picking | Compare the entry, extreme, loop, early-end and return frames; for handoff and exit also check all poses, 1 ms before and after boundaries, and stop-frame instants. Hit areas stay in sync with display coordinates |
| V3 Basic external pack | Test omitted optional fields and an empty array once each. Typing, mouse movement and clicks, sitting still, blinking, rest reminder and late-night idle | The four base behaviors work, with no character interaction hot areas, hints, menus or optional-action timers. The reminder can be clicked, time out and re-trigger, and the window can be dragged |
| V3a Partial registration | Head-touch only, cheek-pinch only, menu face-rubbing only, combined registrations and different members of the same pack, replaying old events | The set that can actually be triggered matches the registry. Menu face-rubbing does not auto-trigger a gesture. After switching, no leftover hot areas or old menu events remain |
| V3b Animation independence | Entrance, current-direction handoff and exit with/without animation, 8 combinations in all, plus one-way handoff, cross-pack switching and exiting while hidden | Only the registered animation for the matching event plays. Otherwise it shows, switches or disappears directly, with no substitute transition, no extra waiting and no flashing. Repeated exit cleans up only once |
| V3c Custom interaction | With the build fixed, load the 3.4 ear-tug example, then move the hot area and transform to the tail. Test scaling, dragging out, release, focus loss and switching | Values mid-drag match 3.4 and recover after the rebound. The variant responds only to the new area, renaming an action doesn't affect the effect, and the host has no per-action or per-body-part branches |
| V3d Custom idle and random | Register zero, one and several respectively. Fixed clock and random sequence, covering wait threshold, loop, input interruption, probability, weight and cooldown | Idle and random can be enabled separately without requiring each other. Only eligible actions run, none repeats during cooldown or lingers after a member switch |
| V4 Install boundaries | Cancel, corrupted archive, duplicate name, over-limit, illegal path, wrong version, invalid coordinates, write failure, removed pack | Returns an understandable error, the old selection still runs, the user's original file is untouched, and legal boundary values can load |
| V5 State consistency | Upgrade from old config, rapid pack and member switching, late events, hide/restore, restart, missing pack, uninstall, menu rebuild | Picture, menu and saved target end up consistent, unrelated settings are unchanged, and no leftover gestures or wrong member titles remain |
| V6 Platforms | Windows small-scale launch and text scaling, macOS hide/restore and menus, Linux X11 and Wayland sessions, browser demo | Keeps each platform's existing input support range, native and custom menus behave the same, and both normal and low-power modes can wake |
| V7 Resources | Suggest 3 rounds each on the same machine and build mode: sitting still 60 s, typing 30 s, 50 consecutive pack swaps, 10 hide/restore cycles, idle 60 s | Record the process-tree memory basis, peak, steady value, frame cost p50/p95, active instance and timer counts. After returning to built-in no old pack is held, and there is no sustained accumulation in the second half. When exceeding the A2 fluctuation range, attach the reason and a re-measurement |

**Keeping evidence on failure**: Keep the reference SHA, current SHA or patch identifier, platform, WebView version, character ID, layout, facing, time point, expected and actual. Picture failures output the original image, the new image, the diff image and the first differing coordinate. Large files stay in the temporary output directory or CI artifacts, and this document records reproducible commands and permanent links. Do not overwrite the reference with new output before the fix.

### Existing Commands

Run from the repository root. Prepare dependencies per the repository instructions if not installed. Below is Bash syntax; run the commands on each platform separately.

```bash
# Frontend changes. Use a temp directory to avoid overwriting local dist/frontend
git status --short --branch
git rev-parse HEAD
node scripts/check-cadence.mjs
node scripts/check-character-catalog.mjs
node scripts/check-character-actions.mjs
node scripts/check-character-pack-format.mjs
node scripts/check-character-behavior.mjs
node scripts/check-vector-pack-runtime.mjs
node scripts/check-activation-transactions.mjs
node scripts/check-desktop-ui.mjs
node scripts/check-pack-stress-and-recovery.mjs
node scripts/check-author-walkthrough.mjs
node scripts/check-stage-g-extensions.mjs
# Offline validation and packing of an external character pack
node scripts/ybpack.mjs validate examples/character-packs/sprouts-starter
node scripts/ybpack.mjs pack examples/character-packs/sprouts-starter -o /tmp/sprouts.ybpack
out_dir=$(mktemp -d)
npm run build -- --outDir "$out_dir"
find "$out_dir" -iname '*.webp' -print
git diff --check

# A1 character rendering, hit and stop-frame baseline (needs local Chromium/Chrome or Playwright Chromium; use --browser to specify)
# Expected output of the full comparison: PASS character rendering (full): 604 frames (V1=256, V2=348), 274 hit areas (103572 probes), 154 timing checks, 0 RGBA/hit/timing diffs
node scripts/check-character-rendering.mjs --ref aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b --mode full
# Full baseline comparison through the PackRuntime adapter layer (verifies B2/B4)
node scripts/check-character-rendering.mjs --ref aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b --mode full --via-runtime
# Quick everyday comparison (444 frames, ~6s)
node scripts/check-character-rendering.mjs --ref aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b --mode quick
# Baseline self-comparison + detection and recovery checks for the three perturbation types (color/hit/stop-frame)
node scripts/check-character-rendering.mjs --ref aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b --mode full --self-test

# A2 / V7 browser-mode resource and frame-cost baseline (production build + HeadlessChrome + Linux /proc VmRSS + CDP metrics)
node scripts/measure-resource-baseline.mjs --rounds 3 --profile a2
# Full V7 long-run stress profile (60s sitting / 30s typing / 10 handoffs / 10 hide-restores / 60s idle)
node scripts/measure-resource-baseline.mjs --rounds 3 --profile v7
```

```bash
# Rust changes. Prepare dependencies per the local Tauri environment first
cargo test --locked --manifest-path src-tauri/Cargo.toml

# Linux X11 specific, same as the existing Ubuntu CI
xvfb-run -a cargo test --locked --manifest-path src-tauri/Cargo.toml receives_raw_keys_on_x11 -- --ignored

# macOS, with Xcode command line tools. ref_dir reuses the reference directory built in A1
bash scripts/check-rendering.sh "$ref_dir"
```

[check-rendering.sh](../scripts/check-rendering.sh) depends on Cocoa and WKWebView and uses the current source as the reference by default. It appends test exports to a temporary copy and mainly checks the keyboard, caches and some stop-frame logic. These exports must be maintained during refactoring. Running only this script cannot prove that all character animations are unchanged. [check-cadence.mjs](../scripts/check-cadence.mjs) only verifies the pacing algorithm. After A1, C1 and D1 add new tools, fill in the real commands, run conditions and expected output here.

## 7. AI Workflow Rules

1. **Take over**. Read the board, the latest handoff and the target task, and check HEAD, `git status`, related diffs and existing tests. If the board lags behind the code, verify and add records first. Existing untracked files are not products of this task.
2. **Advance**. Reproduce the target scenario or add a failing case first, then make the smallest change. Verify drawing, format, storage and UI separately where possible. When an existing defect is found, keep the pre-change repro evidence and distinguish regressions from this round from pre-existing problems.
3. **Accept**. Run the matching matrix for the task. Record pass, fail, not run and why. A passing build only proves the build succeeds. Actions or platforms the tests don't cover are not marked complete. If a platform is temporarily unavailable, keep the pending item and continue independent work.
4. **Hand off**. Update Section 1, the task checkmarks and Section 8 together. In "Next step" write the specific number, entry point, first operation and expected result. When there are new design decisions, record the reason, the affected old packs and the migration path, to keep later sessions from following obsolete conventions.
5. **Recover**. Keep changes that can be verified on their own, by phase. If B shows pixel regressions, switch back to the original drawing entry for comparison first. If C to E show loading problems, keep the built-in path and the last valid selection. Do not work around failures by clearing user config or deleting the whole data directory.

### Handoff Template

```md
### YYYY-MM-DD · Task number · Done / In progress / Pending verification / Blocked

- Baseline and current changes: branch, reference SHA, current SHA or uncommitted file scope
- Done: observable results and key files / symbols
- Verification: case numbers, commands, platform, coverage count, measured results and where the evidence is
- Unverified or failed: minimal repro, cause, impact scope and recovery method
- Design changes: reason, compatibility impact, sample packs or tests that need syncing
- Next step: task number, which entry point to open first, what to do first, and what counts as a pass
```

## 8. Handoff Log (Newest First)

### 2026-12-15 · Convergence fixes and single-commit cleanup (`feat/character-plugins`)

- Merged the review fixes and consolidated them into a single commit based on `main@aacfdcb`:
  - Storage directory isolation changed to `pack_.<pack_id>` (keeping reads from the old directory and uninstall protection for shared directories), and the custom-named model `characters/<name>.json` is now allowed and validated uniformly.
  - The enable transaction was consolidated so `main` is the only committer, Rust validates `request_seq` under a lock, broadcasts carry `requestSeq` to prevent echo interruption, and `Quit` and built-in member switching both go through the transaction pipeline.
  - The production entry [main.ts](../src/main.ts) gained the three-state gestures for external packs (click / 400 ms long press / drag converted by `modelScale`), auto-blink sleep, idle/random/rest reminders, dynamic entrance/exit durations and same-pack handoff animations; fixed `tracks[].loop` overriding the outer `loop`; moved `activeVectorRuntime?.controller.isAnimating` in `finishMotion()` under the `!isHidden()` condition.
  - [ybpack.mjs](../scripts/ybpack.mjs) now uses the `esbuild` JS API (Windows-friendly, zero temp files), the Windows `pwsh` step in [character-plugins.yml](../.github/workflows/character-plugins.yml) gained a `$LASTEXITCODE` check, and the custom-named model notes in [character-pack-guide.md](character-pack-guide.md) were synced.
- Re-test results: native Windows `cargo check/test --locked` **31 passed; 0 failed; 2 ignored (0 warnings)**; all 11 frontend scripts under WSL (including the 5-suite `check-desktop-ui.mjs`), `npm run ybpack:validate`, a temp-directory `npm run build` (54 modules, 0 `.webp`) and A1 `--mode full --via-runtime` (604 frames with 0 differences) all pass.
- Next step: push the branch to run the three-platform GitHub Actions CI and finish the real-machine desktop experience check, then tick F1.

### 2026-12-15 · F1 cross-platform CI setup, native Windows desktop build and macOS export check

- Baseline and current changes: branch `feat/character-plugins`, based on `383817f` (reference baseline `main@aacfdcb`). Added: `.github/workflows/character-plugins.yml`; modified: `scripts/check-desktop-ui.mjs`, `docs/character-plugin-plan.md`.
- Done:
  - Added the three-platform automated regression workflow [character-plugins.yml](../.github/workflows/character-plugins.yml):
    - `verify-ubuntu` (`ubuntu-22.04`): all 11 scripts + `ybpack:validate` + a 0-`.webp` production build + A1 `--mode full --via-runtime` + Rust `cargo check/test --locked` + the `xvfb-run` X11 raw-key test.
    - `verify-windows` (`windows-latest`): Node validation + `npm run build` + native Windows `cargo check/test --locked`.
    - `verify-macos` (`macos-latest`): Node validation + `npm run build` + `bash scripts/check-rendering.sh` (WKWebView) + native macOS `cargo check/test --locked`.
  - Tightened the narrow-window test width in [check-desktop-ui.mjs](../scripts/check-desktop-ui.mjs) to exactly `minWidth: 340` from `tauri.conf.json` (`340 × 760`), confirming 0 horizontal overflow.
  - Verified the two-version test-export packaging flow of `scripts/check-rendering.sh` (`reference.js` 649,372 B / `current.js` 666,916 B, 0 warnings), confirming that the B2–G3 refactors did not break the macOS WKWebView verification entry.
  - Completed the frontend build + `cargo build --locked` full desktop binary link in a native Windows 11 environment (`yierbubu.exe`, 21,323,264 B, 0 warnings, 8.92 s).
- Unverified or awaiting verification: the first actual runs of the three-platform GitHub Actions and real-machine desktop window interaction checks on Windows / macOS / Ubuntu (to be backfilled after pushing this branch, then tick F1).
- **Next step**: commit this round's CI and F1 preparation changes → push `feat/character-plugins` to trigger the three-platform GitHub Actions CI → run import, switching, restart, uninstall and menu/text-scaling on real Windows / macOS / Ubuntu machines and tick F1.

### 2026-12-15 · G1, G2, G3 done (Phase G closed) · Only F1 cross-platform real-machine/CI verification remains

- Baseline and current changes: branch `feat/character-plugins`, based on `b18421e` (reference baseline `main@aacfdcb`). Added: `scripts/check-stage-g-extensions.mjs`; modified: `src/characters/{types,behavior}.ts`, `src/characters/vector/{schema,compiler,runtime}.ts`, `src/main.ts`, `src-tauri/src/character_packs/validator.rs`, `src-tauri/src/desktop.rs`, `docs/character-pack-format.md`, `docs/character-plugin-plan.md`.
- Done:
  - **G1**: Landed `layers[].deformers[]` (local control-point binding + `maxOffset` safety clamp) and `layers[].shapes[].morphTargets` (strict command-sequence topology pairing; mismatches report `ERR_MORPH_TOPOLOGY_MISMATCH`) in both the TS and Rust validators; at runtime, when inactive it reuses the static `Path2D` with zero allocation, when active it supports 8-direction soft pulls with spring rebound, and unregistered members create no gesture hot areas.
  - **G2**: Landed `anchors.mouth` / `anchors.custom`, `props[]` (the `behindDesk`/`front`/`overlay` occlusion layers and the `seat`/`mouth`/`leftHand`/`rightHand`/custom anchors) and the `prop.<id>.*` / `hand.<left|right>.x|y|blend` targets; verified front/back occlusion, the mouth anchor and early-interruption cleanup using two prop actions (holding a cup to drink tea + putting on glasses), and that adding the actions needed no changes to the scheduling branches in `actions.ts`/`behavior.ts`/`main.ts`.
  - **G3**: Landed the optional timeline and handoff budgets `durationMs` (≤10,000 ms), `maxFrames` (≤600, low-power stepping), `holdIntervals` (hooked into `transitionHoldUntil`), `mirrorOnFlip` and `handoffs[].partnerBehavior` (two-character same-frame two-way handoff); on the Rust side, [desktop.rs](../src-tauri/src/desktop.rs) gained `exit_animation_timeout_ms`, which dynamically computes the exit wait cap from the exit duration declared by the member, with members that have no exit still quitting instantly; all 5 v1 positive samples and 13 negative samples remain 100% compatible.
- Verification:
  - **Native Windows 11 Rust**: `cargo check --locked` (0 warnings) + `cargo test --locked` → **`30 passed; 0 failed; 2 ignored` (0 warnings, 0.37 s)**, including the new `validates_stage_g_deformers_morphs_props_and_paired_handoffs_and_enforces_budgets` and `exit_animation_timeout_ms` coverage.
  - **WSL `linux-x64` (Node `v24.18.1`, `HeadlessChrome/156.0.0.0`)**:
    - `node scripts/check-stage-g-extensions.mjs` → `PASS` (G1 8-direction pull/interpolation/rebound/isolation, G2 two props/hand-to-mouth/interruption, G3 two-way paired handoff/mirroring/stop-frames/low-power frame budget, backward compatibility of the 5 v1 packs).
    - The full regression of 11 scripts + a temp-directory `npm run build` (0 `.webp`) + A1 `--mode full --via-runtime` (604 frames, 274 hits, 154 timing checks, 0 differences) all pass.
- Unverified or awaiting verification: same as before; only F1's three-platform native real-machine/CI verification remains (Windows WebView2 real-machine text scaling and tray, macOS WKWebView `check-rendering.sh` and menus, Ubuntu X11/Wayland `xvfb-run` and the native GTK menu).
- **Next step**: after committing the Phase G changes, finish the F1 three-platform real-machine verification in the matching desktop environments or GitHub Actions CI and tick F1, then prepare the merge and release per the [Release Guide](release-guide.md).

### 2026-12-15 · F2, F3 done · F1 local automated regression passed (awaiting cross-platform real-machine/CI verification)

- Baseline and current changes: branch `feat/character-plugins`, based on `23715f4` (reference baseline `main@aacfdcb`). Added: `examples/character-packs/sprouts-starter/{manifest.json,LICENSE.txt,characters/{a,b}.json}`, `scripts/ybpack.mjs`, `scripts/check-pack-stress-and-recovery.mjs`, `scripts/check-author-walkthrough.mjs`, `docs/character-pack-guide.md`; modified: `package.json`, `README.md`, `docs/character-pack-format.md`, `docs/character-plugin-plan.md`, `src-tauri/src/character_packs/{archive,store}.rs`, `src-tauri/src/desktop.rs`.
- Done:
  - **F2**:
    - Added `recovers_from_interrupted_install_and_handles_limit_sized_legal_pack` in [store.rs](../src-tauri/src/character_packs/store.rs) (verifies cleanup of `.tmp-*` leftovers from an interrupted install, and installing and uninstalling a limit-size legal 128-layer / 19,848-command `.ybpack` archive); added `falls_back_cleanly_when_active_pack_model_is_corrupted_on_disk_at_restart` in [desktop.rs](../src-tauri/src/desktop.rs) (verifies that when the active pack's `characters/a.json` is corrupted on disk plus interrupted leftovers exist, restart falls back to the last built-in member, fully preserves `opacity/scale/keyboardLayout/position/click_through/restReminder` and doesn't harm other installed packs); also cleaned up 2 compile warnings on non-test targets under `cargo check --locked`, reaching 0 warnings overall.
    - Added [check-pack-stress-and-recovery.mjs](../scripts/check-pack-stress-and-recovery.mjs), which measures memory/handle/pixel consistency for an extreme valid model (128 layers / 19,848 commands) and 50 consecutive pack swaps.
    - Completed 3 rounds of A2 re-measurement on the `23715f4` production build (`/tmp/yierbubu-f2-a2-check.json`).
  - **F3**:
    - Landed the original sample pack [examples/character-packs/sprouts-starter/](../examples/character-packs/sprouts-starter/) (with `LICENSE.txt`) and confirmed `src/` has zero references.
    - Landed the CLI [ybpack.mjs](../scripts/ybpack.mjs) with zero new dependencies (reusing the 25 error codes of [schema.ts](../src/characters/vector/schema.ts) + strictly restricted ZIP read/write validation + deterministic packing, wired to `ybpack:validate` / `ybpack:pack` in `package.json`).
    - Wrote [character-pack-guide.md](character-pack-guide.md) and cross-linked it from [README.md](../README.md) and [character-pack-format.md](character-pack-format.md); [check-author-walkthrough.mjs](../scripts/check-author-walkthrough.mjs) and Rust `installs_starter_example_pack_with_license_and_completes_lifecycle` verified the lifecycle of fresh-directory copy → rename and reshape outline → validate and pack → negative-case blocking → browser rendering and storage.
- Verification (F1 locally runnable matrix + F2 + F3):
  - **Native Windows 11 Rust** (`x86_64-pc-windows-msvc`, `cargo 1.98.1` / `rustc 1.98.1`):
    - `cargo check --locked --manifest-path src-tauri/Cargo.toml` → `PASS` (0 warnings)
    - `cargo test --locked --manifest-path src-tauri/Cargo.toml` → **`29 passed; 0 failed; 2 ignored` (0 warnings, 0.38 s)**
  - **WSL `linux-x64` (Node `v24.18.1`, `HeadlessChrome/156.0.0.0`, DPR=1)**:
    - V1 / V2: `check-character-rendering.mjs --ref aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b --mode full --via-runtime` → `PASS` (604 frames, 274 hits / 103,572 probes, 154 timing checks, 0 differences, 9,250 ms).
    - V3–V3d / V4 / V5 / V6 (browser mode): `check-cadence`, `check-character-catalog`, `check-character-actions`, `check-character-pack-format`, `check-character-behavior`, `check-vector-pack-runtime` (8 suites, 0 bear-drawer calls), `check-activation-transactions`, `check-desktop-ui` (4 suites), `check-author-walkthrough` and `npm run ybpack:validate` all `PASS`; a temp-directory `npm run build` gave 54 modules, 701 ms, 0 `.webp`.
    - V7 / F2 extreme stress: `check-pack-stress-and-recovery.mjs` → `PASS`: the 128-layer / 19,848-command model compiles in `9.5–12.4 ms`, 48-frame drawing p50 `4.9–5.4 ms` / p95 `8.0–8.3 ms` / max `9.4–12.6 ms`; across 50 consecutive pack swaps `dispose` `52/52`, switch p50 `3.2 ms` / p95 `11.4 ms`, post-GC JSHeap #10→#50 `3.997 → 4.160 MiB` (`+0.163 MiB`), DOM constant at `12` / Listeners at `0`, 0 pixel differences after switching back to built-in.
    - V7 / F2 A2 3-round production re-measurement (`/tmp/yierbubu-f2-a2-check.json`): cold-start Heap `1.38 MiB` (p50 `0.3–0.5 ms` / p95 `0.7–0.8 ms`), sitting still `0` frames, typing `525–526` frames (p50 `0.4–0.5 ms` / p95 `0.8–0.9 ms`), two-way handoff `439–441` frames (p50 `0.3 ms` / p95 `0.8–0.9 ms`), 10 hide/restore cycles and 6 s idle `0` frames (Heap stable at `1.96 MiB`, DOM `113`, Listeners `26`, Timers `1`).
- Unverified or awaiting verification (why F1 stays unchecked):
  - **Real-machine Windows desktop UI**: small-scale launch, real WebView2 three-level menu and tray interaction under system text scaling.
  - **macOS**: `bash scripts/check-rendering.sh` (WKWebView), hide/restore, native menu and input monitoring.
  - **Ubuntu X11 / Wayland**: `xvfb-run -a cargo test --locked --manifest-path src-tauri/Cargo.toml receives_raw_keys_on_x11 -- --ignored`, the native GTK dynamic right-click menu and Wayland session behavior.
- **Next step**: run the three native desktop checks above on Windows / macOS / Ubuntu (or GitHub Actions CI) and backfill the F1 evidence; check release items per the [Release Guide](release-guide.md); schedule Phase G (G1–G3) separately as needed.

### 2026-12-15 · E1, E2, E3 done (Phase E closed) · F1 not started

- Baseline and current changes: branch `feat/character-plugins`, based on `67e0cc1` (reference baseline `main@aacfdcb`). Added: `src/characters/activation.ts`, `scripts/check-activation-transactions.mjs`, `scripts/check-desktop-ui.mjs`; modified: `src/desktopApi.ts`, `src/main.ts`, `settings.html`, `src/settings.css`, `src/settings.ts`, `pet-menu.html`, `src/petMenu.css`, `src/petMenu.ts`, `src-tauri/src/desktop.rs`, `src-tauri/src/main.rs`, `docs/character-plugin-plan.md`.
- Done:
  - **E1**: Added `ActivationCoordinator` ([activation.ts](../src/characters/activation.ts)) linking the main window's offscreen trial-draw → `requestSeq` sequence check → `set_character_selection` persistence and broadcast → release of the old instance; it covers A→B→A, out-of-order replies where the earlier request arrives later, disk-write failure keeping the old pack and releasing the candidate, a hidden window parking the target and trial-drawing after becoming visible, uninstall cancelling a pending target, realigning to the snapshot after a lost broadcast, and exit taking priority; on the Rust side [desktop.rs](../src-tauri/src/desktop.rs) gained `request_character_selection`, `confirm_pet_exit` and `selection_has_exit_animation`, so with no exit animation it quits directly without showing the window or waiting 2850 ms, and with one it races the completion signal against the 2850 ms timeout; the external vector gestures and right-click custom actions in [main.ts](../src/main.ts) are wired end to end, and changing preferences such as opacity/keyboard layout no longer switches back to a built-in character.
  - **E2**: [settings.html](../settings.html), [settings.css](../src/settings.css) and [settings.ts](../src/settings.ts) hook in `#character-packs-panel`; in browser mode without `__TAURI__` the import panel auto-hides; desktop mode supports local import, telling same-named members apart precisely by `(packId, memberId)`, plain-text rendering (against HTML/XSS injection), capability summary tags, uninstall protection while in use, quick switch back to built-in, and `role="status"` announcements for status/fallback/errors. During testing, `check-desktop-ui.mjs` caught, in a 360 px narrow viewport, a long name making the CSS Grid overflow horizontally by 577 px; it was fixed to 0 overflow by adding `min-width: 0` to `section`, `.pack-card`, `.pack-card-title` and `.pack-card-meta`.
  - **E3**: [desktop.rs](../src-tauri/src/desktop.rs) changed `SwitchCharacter` into a generic same-pack partner switch, added `InteractAction` with `selectionVersion` validation, extended `PetMenuState` (`theme`/`switchLabel`/`menuActions`) and changed the Linux native right-click menu into a dynamic rebuild via `Mutex<Option<ContextMenu>>` (omitting the empty submenu with zero actions, encoding `act:<version>:<actionId>` to block stale-pack events); [pet-menu.html](../pet-menu.html), [petMenu.css](../src/petMenu.css) and [petMenu.ts](../src/petMenu.ts) adapt to `data-theme="warm"|"cool"`, hide `#interact-trigger` with zero actions and shrink the layout width, render custom actions, and show no clipping at 150% font scaling.
- Verification:
  - **Native Windows Rust locked tests** (`cargo 1.98.1` / `rustc 1.98.1`): `cargo test --locked --manifest-path src-tauri/Cargo.toml` → **`26 passed; 0 failed; 2 ignored` (0 warnings)** (including the new `checks_exit_animation_presence_and_dynamic_menu_action_ids`).
  - **Full frontend and UI run** (WSL `linux-x64`, Node `v24.18.1`, `HeadlessChrome/156.0.0.0`):
    - `node scripts/check-activation-transactions.mjs` → `PASS`
    - `node scripts/check-desktop-ui.mjs` → `PASS` (4 groups of browser tests on real Vite output: browser preview, browser settings hiding the import area, desktop settings with narrow window / long names / duplicate names / injection protection / focus / preferences not switching back / switching back and uninstalling, and desktop menu three-tier dynamic rebuild and 150% scaling)
    - `node scripts/check-character-pack-format.mjs`, `check-character-behavior.mjs`, `check-vector-pack-runtime.mjs`, `check-character-catalog.mjs`, `check-character-actions.mjs`, `check-cadence.mjs` → all `PASS`
    - A temp-directory `npm run build` → `PASS` (54 modules, 0 `.webp`)
    - `node scripts/check-character-rendering.mjs --ref aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b --mode full --via-runtime` → `PASS` (604 frames, 274 hits / 103,572 probes, 154 timing checks, 0 differences, 9,368 ms)
- Unverified or limited: Windows WebView2 real-machine launch/text scaling, macOS WKWebView hide/restore and menus, and the Linux X11/Wayland native GTK menu are left for F1 to verify on the matching platforms or in CI.
- **Next step F1 / F2 / F3**: first finish the F2 performance and fault-recovery stress tests (on top of A2, adding an extreme valid 128-layer / nearly 20,000-command model, 50 consecutive pack swaps, and the interrupted-install and current-pack-corruption restart-fallback tests) and the F1 runnable-item regression record, then advance F3 offline pack validation scripts, the example directory and author/user docs, and run a fresh-directory end-to-end drill.

### 2026-12-15 · D1, D2, D3 done (Phase D closed) · E1 not started

- Baseline and current changes: branch `feat/character-plugins`, based on `3b4181c` (reference baseline `main@aacfdcb`). Added: `src-tauri/src/character_packs/{mod,validator,archive,store,picker}.rs`; modified: `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/src/main.rs`, `src-tauri/src/desktop.rs`, `src/desktopApi.ts`, `docs/character-plugin-plan.md`.
- Done:
  - **D1**: Implemented the restricted Rust ZIP reader (4 MiB archive / 16 MiB decompressed / 64 KiB manifest / whitelisted entries only / blocking traversal, absolute paths, symlinks, nested archives and case collisions) and the full model/action/budget validator, sharing the same 25 stable error codes and exact field paths with the frontend [schema.ts](../src/characters/vector/schema.ts), directly consuming all 5 positive and 13 negative cases in `tests/fixtures/character-packs/`.
  - **D2**: Implemented isolated managed storage in the app data directory `character-packs/` (atomic disk writes, cleanup of leftover `.tmp-*` at startup, the list reading only the `index.json` summary, revalidation by ID on load, rejecting duplicate-ID overwrites, rejecting uninstall of the built-in or in-use pack, never touching the user's original file), added native file pickers for all three platforms, and registered Tauri commands with window-whitelist authentication in [main.rs](../src-tauri/src/main.rs).
  - **D3**: `SavedSettings` gained a fault-tolerant `characterSelection` (`RawSelectionField`), where abnormal values don't break the other preferences or window position; kept `preferences.character` as the fallback (never writing an external ID into the old enum); at startup it automatically validates missing/corrupted packs and repairs only the selection field, recording a specific `selectionFallbackReason`; `PetSettings` and the camelCase fields of [desktopApi.ts](../src/desktopApi.ts) are fully aligned.
- Verification:
  - **Native Windows Rust locked tests** (`cargo 1.98.1` / `rustc 1.98.1`, `CARGO_TARGET_DIR=D:\temp\yierbubu-cargo-target`): `cargo test --locked --manifest-path src-tauri/Cargo.toml` → **`25 passed; 0 failed; 2 ignored` (0 warnings)**, including all new D1 (5 positive + 13 negative validations + 8 kinds of ZIP safety boundaries), D2 (install/dedup/uninstall/leftover cleanup/on-disk tampering detection) and D3 (old-config upgrade/bad-field fallback/external round trip/missing-pack fallback) unit tests and all existing unit tests.
  - **Frontend regression** (WSL `linux-x64`, Node `v24.18.1`): `check-character-pack-format.mjs`, `check-character-behavior.mjs`, `check-character-catalog.mjs`, `check-character-actions.mjs`, `check-cadence.mjs` and a temp-directory `npm run build` (49 modules, 0 `.webp`) all pass.
- Unverified or limited: the Linux/macOS native file picker paths and Linux X11 CI await verification on the matching platforms; the 2 existing `#[ignore]` Windows Task Scheduler tests stay ignored.
- **Next step E1**: wire up the enable transaction in [main.ts](../src/main.ts) and [desktop.rs](../src-tauri/src/desktop.rs) (subscribe to `pet-character-selection` with request-sequence dedup, the main window's `load_character_pack` compile and trial-draw keeping the old pack on failure, a hidden window parking the pending target, trial-draw and commit after becoming visible, and skipping the Rust-side window show and fixed 2850 ms delay when there is no exit animation), then advance E2 (settings import/management/browser downgrade) and E3 (dynamic menus and input on both ends).

### 2026-12-15 · C1, C2, C3 done (Phase C closed) · D1 not started

- Baseline and current changes: branch `feat/character-plugins`, based on `7b0ada8` (reference baseline `main@aacfdcb`). Added: `docs/character-pack-format.md`, `src/characters/behavior.ts`, `src/characters/vector/{schema,compiler,runtime}.ts`, `tests/fixtures/character-packs/` (5 positive + 13 negative samples and `invalid/expected.json`), `scripts/check-character-pack-format.mjs`, `scripts/check-character-behavior.mjs`, `scripts/check-vector-pack-runtime.mjs`.
- Done:
  - **C1**: Finalized the v1 specification document and the frontend validator (25 stable error codes, the path whitelist `M/L/Q/C/Z`, color/layer/hot-area/keyframe order and resource budget limits), and produced 5 positive and 13 negative test samples that Rust D1 can reuse directly.
  - **C2**: Implemented the purely data-driven `BehaviorController` (zero action-name/body-part-name branches) and `createVectorPackRuntime` (compile `Path2D` once, share the keyboard & mouse `DeviceTheme`, map the seated pose uniformly to `(300, 318)`, forearms stretch within `maxReach` without breaking, hot areas output only per registration and follow layer transforms).
  - **C3**: On the same compiled output, completed the full browser-side E2E of "built-in → Leaf → Bud → built-in" and V3/V3a/V3b/V3c/V3d, verifying that, with no TS/Rust code changed and only the JSON swapped (`sprouts-full` → `sprouts-variant`), the silhouette changes, hot areas move and new actions run; asserted 0 bear-drawer calls while an external pack is active, pixel-identical after switching back to built-in, and A1 full still at 0 differences.
- Verification (WSL `linux-x64`, Node `v24.18.1`, `HeadlessChrome/156.0.0.0`, DPR=1):
  - `node scripts/check-character-pack-format.mjs` → `PASS` (5 positive and 13 negative samples exactly match error codes and field paths, production `src/` has 0 test-asset references).
  - `node scripts/check-character-behavior.mjs` → `PASS` (3.4 ear-tug `scaleY=1.175` / `rotationDeg=9°`, endpoint clamping, spring rebound, looping/one-shot keyframes, gesture preemption and interruption cleanup).
  - `node scripts/check-vector-pack-runtime.mjs` → `PASS` (all 8 browser E2E suites pass, 0 bear-drawer calls while an external pack is active).
  - `node scripts/check-character-catalog.mjs`, `check-character-actions.mjs`, `check-cadence.mjs` → `PASS`.
  - A temp-directory `npm run build` → `PASS` (49 modules, 0 `.webp`).
  - `node scripts/check-character-rendering.mjs --ref aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b --mode full --via-runtime` → `PASS` (604 frames, 274 hits, 154 timing checks, 0 differences, 8,876 ms).
- Unverified or limited: Phase D Rust/ZIP read validation and native desktop integration haven't started; this WSL machine lacks `webkit2gtk-4.1`, so on entering D1 confirm how to run unit tests for the pure-Rust validation module (e.g. split out a standalone validation crate or add system dependencies).
- **Next step D1**: check `src-tauri/Cargo.toml` and the local `cargo` availability, and design `src-tauri/src/character_packs/` (restricted ZIP whitelist reading, manifest/model/action/resource-budget validation, reusing the positive and negative sample packs in `tests/fixtures/character-packs/` and `invalid/expected.json` to align stable error codes).

### 2026-12-15 · B2, B3, B4 done (Phase B closed) · C1 not started

- Baseline and current changes: branch `feat/character-plugins`, based on `eec38a0` (reference baseline `main@aacfdcb`). Added: `src/characters/deviceTheme.ts`, `src/characters/runtime.ts`, `src/characters/actions.ts`, `src/characters/builtin/actions.ts`, `src/characters/builtin/runtime.ts`, `scripts/check-character-actions.mjs`; modified: `src/characters/types.ts`, `src/keyboard.ts`, `src/keyProjection.ts`, `src/main.ts`, `scripts/check-character-rendering.mjs`, `docs/character-plugin-plan.md`.
- Done:
  - **B2**: Extracted `DeviceTheme` (`warm` / `cool`); the `keyboard.ts` cache key and palette, the `keyProjection.ts` projection light beam and the `mouse.ts` click effects all now consume the device theme; `CharacterRuntimeHost` + `createBuiltinPackRuntime()` took over all `drawFrame` branches of `main.ts`, `HitRegion[]` hits, transition stop-frames and layer release. A1 gained a `--via-runtime` mode that drives `PackRuntime` directly and compares frame by frame against the original `aacfdcb` functions (during development it immediately caught and fixed a defect where `facing` was hard-coded to `'left'`).
  - **B3**: Built `ActionRegistry` (starting from an empty set, with no fixed slots, indexing gestures/menus/idle/random/reminders/entrance/exit and directed handoffs by member and trigger type), and added the DOM-independent `src/characters/builtin/actions.ts` explicitly registering all existing actions and weights of Yier and Bubu; `main.ts` dropped its character-name-based short-idle/menu branch checks, and with zero registrations skips idle timers, transition state and exit waiting.
  - **B4 decoupling audit**: the generic modules `src/characters/{catalog,runtime,actions}.ts`, `keyboard.ts`, `keyProjection.ts` and `mouse.ts` all have **0** character-name or `isBubu` references. Places allowed to keep them:
    - Built-in drawers and action data: `bearScene.ts`, `chairLimbs.ts`, `characterSwitch.ts`, `cheekPinch.ts`, `cheekRub.ts`, `drumstick.ts`, `entrance.ts`, `exit.ts`, `exitPoses.ts`, `fishing.ts`, `idleActions.ts`, `makeup.ts`, `noodle.ts`, `stretch.ts`, `stretchMotion.ts`, `switchPoses.ts`, `src/characters/builtin/{catalog,runtime}.ts`.
    - Compatibility/migration type aliases: `src/characters/types.ts` (`LegacyCharacterName`), `src/characters/deviceTheme.ts` (legacy value `'布布'` (Bubu) mapping).
    - Product copy and the preview/desktop UI awaiting Phase E refactoring: `src/main.ts` (only 2 left: the startup error text for missing Canvas and the preview page's radio reading `syncCharacter()`), `src/petMenu.ts`, `src/petMenu.css`, `src/settings.ts`.
- Verification (WSL `linux-x64`, Node `v24.18.1`, `HeadlessChrome/156.0.0.0`, DPR=1):
  - `node scripts/check-character-actions.mjs` → `PASS` (covering V3a/V3b/V3d, empty/partial/mixed registration, 8 entrance/exit and handoff combinations, one-way handoff, independent idle and random with mock clock/cooldown, version blocking of late events, `cacheKey` invalidation on reloading the same pack, and `dispose()` counts).
  - `node scripts/check-character-catalog.mjs` and `node scripts/check-cadence.mjs` → `PASS`.
  - A temp-directory `npm run build` → `PASS` (49 modules, 0 `.webp`).
  - **Phase B gate A1**: `node scripts/check-character-rendering.mjs --ref aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b --mode full --via-runtime` → `PASS` (604 frames, 274 hits / 103,572 probes, 154 timing checks, 0 differences, 9,079 ms).
  - **Phase B gate A2 (3-round re-measurement, `/tmp/yierbubu-b4-a2-check.json`)**: cold-start Heap `1.36 MiB` (p50 `0.4–0.5 ms` / p95 `0.8 ms`), sitting still `0` frames, typing p50 `0.4 ms` / p95 `0.8–0.9 ms`, handoff `439–441` frames (p50 `0.3 ms` / p95 `0.8–0.9 ms`), hide/restore and idle `0` frames (Heap stable at `1.95 MiB`, DOM `113`, Listeners `26`, Timers `1`). Frame cost and idle behavior match the A2 baseline, with Heap up only ~0.07–0.10 MiB (static metadata of the action registry) and no sustained growth.
- Unverified or limited: same as before; native desktop platform tests (Linux WebKitGTK/X11, Windows WebView2, macOS WKWebView) await the matching platforms.
- **Next step C1**: create `docs/character-pack-format.md` and `tests/fixtures/character-packs/` (including the JSON validator/schema and the test script `scripts/check-character-pack-format.mjs`), and prepare the original "Sprout Pals", a zero-registration pack, a per-member partially registered pack, an original behavior pack for the 3.4 ear-tug/tail-sway/ear-twitch and its variant that changes only the action ID/hot area/target layer/parameters, plus all kinds of invalid samples with expected error fields.

### 2026-12-15 · A1, A2, B1 done · B2 not started

- Baseline and current changes: branched a new `feat/character-plugins` from `main@aacfdcb` (after the original `928c139`, `main` merged PR #43 animation optimizations and fixes, so the reference baseline was updated to `aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b`). New uncommitted files: `scripts/check-character-rendering.mjs`, `scripts/measure-resource-baseline.mjs`, `scripts/check-character-catalog.mjs`, `src/characters/types.ts`, `src/characters/catalog.ts`, `src/characters/builtin/catalog.ts`. The pre-existing untracked demo videos `docs/demos/*.mp4` were left untouched.
- Done:
  - **A1**: [check-character-rendering.mjs](../scripts/check-character-rendering.mjs) uses pure Node 24 (built-in `WebSocket` + `fetch`) + local `esbuild` + HeadlessChrome CDP to drive a two-version Canvas 2D replay, with no new npm dependency. It covers all 256 V1 frames (337/600/672/1008 × both characters × four layouts × both facings × sitting/edge keys/key combos/mouse move and click) and all 348 V2 frames (entrance, two-way handoff with stop-frame ranges/boundaries ±1 ms, exit with poses #3–#23 and stop-frame boundaries, head rubbing, 8-direction cheek pinch, face rubbing and rest reminder, stretching, slacking off, the entry/loop/exit of phone/sleep/tea/milk tea/instant noodles/drumstick/whistling/makeup/nose-picking, and a 672-scale spot check), and runs 378-point grid hit validation plus screen-pixel-coordinate sync validation on 274 `HeadHitArea` sets. On failure it exports `reference.png`, `current.png`, `diff.png` and `failure.json`.
  - **A2**: [measure-resource-baseline.mjs](../scripts/measure-resource-baseline.mjs) builds the production Vite output in an isolated temp directory and runs 3 rounds of HeadlessChrome sampling, recording the Linux process-tree `VmRSS`, post-GC CDP `JSHeapUsedSize` / `Nodes` / `JSEventListeners`, active timer count and RAF callback cost.
  - **B1**: Added the pure-type [types.ts](../src/characters/types.ts) (zero runtime bytes when bundled by esbuild, no reference to drawing modules), the ID/catalog/partner lookup [catalog.ts](../src/characters/catalog.ts) and the built-in catalog / legacy-value mapping / fallback resolution [builtin/catalog.ts](../src/characters/builtin/catalog.ts), with the matching unit test [check-character-catalog.mjs](../scripts/check-character-catalog.mjs).
- Verification (openSUSE Tumbleweed / WSL `linux-x64`, Node `v24.18.1`, `HeadlessChrome/156.0.0.0`, DPR=1):
  - **A1 full self-comparison and three perturbation types (V1, V2)**: `node scripts/check-character-rendering.mjs --ref aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b --mode full --self-test` → `PASS`: 604 frames (V1=256, V2=348), 274 hit sets (103,572 probes) and 154 timing checks all 0 differences (9,578 ms); the color perturbation reported `pixel_mismatch` (`v1-sit`, 337×281, Yier) and wrote the diff PNG; the hit-area perturbation reported `hit_mismatch` (`v1-sit`, 337×281, Yier); the handoff stop-frame perturbation reported `timing_mismatch` (`switch-hold-deadline`, `t=1655`); after reverting, 0 differences again.
  - **A2 resource baseline (3 rounds, browser-preview production build, `/tmp/yierbubu-a2-baseline.json`)**:
    - Cold start (including the 3000 ms entrance): process-tree RSS 1386.52–1392.64 MiB (mean 1389.87), JS Heap 1.29 MiB, DOM 113, Listeners 26, Timers 1, frames 179–181, frame cost p50 0.4–0.5 ms / p95 0.7–0.8 ms / max 5.4–6.0 ms.
    - Sitting still (6 s): RSS 1383.14–1387.95 MiB, JS Heap 1.28 MiB, **frames 0** (no idle spinning), Timers 1, DOM 113, Listeners 26.
    - Continuous typing (8 s, a fixed sequence of 14 keys + key combos): RSS 1388.43–1395.38 MiB, JS Heap 1.71–1.75 MiB, frames 525, p50 0.4 ms / p95 0.8–0.9 ms / max 2.3–2.8 ms, Timers 2.
    - Two-way handoff (Yier → Bubu → Yier): RSS 1388.92–1397.75 MiB, JS Heap 1.76–1.79 MiB, frames 439–442 (the stop-frame mechanism saves about 130 frames), p50 0.3 ms / p95 0.8–1.0 ms / max 4.9–6.6 ms, Timers 1.
    - Hide/restore (10 rounds of `visibilitychange`): RSS 1101.49–1109.38 MiB, JS Heap 1.84–1.86 MiB, frames 0, DOM 113, Listeners 26, Timers 1.
    - Idle fall-back (6 s): RSS 1101.49–1109.38 MiB, JS Heap 1.84–1.86 MiB, frames 0, DOM 113, Listeners 26, Timers 1 (no sustained accumulation of memory/nodes/listeners).
  - **B1 and regression**: `node scripts/check-character-catalog.mjs` → `PASS`; `node scripts/check-cadence.mjs` → `PASS`; a temp-directory `npm run build` passes (42 modules, 0 `.webp`); `node scripts/check-character-rendering.mjs --ref aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b --mode quick` → `PASS` (444 frames, 218 hits, 154 timing checks, 0 differences); `git diff --check` has no warnings.
- Unverified or limited: native Linux WebKitGTK / X11 tests (this machine lacks `webkit2gtk-4.1`), macOS WKWebView (`scripts/check-rendering.sh`) and the native-desktop process memory basis on Windows WebView2 haven't been run on the matching platforms yet; left to F1/F2.
- Design change: during A1 sampling, passing different `cleanFrame` values (`false` vs `true`) for the same source was found to produce sub-pixel differences at the boundary between Chromium Skia's offscreen cache and direct vector drawing; so A1 fixes both ends to pass `cleanFrame = true`, consistent with production [main.ts](../src/main.ts). Also narrowed B1's pack/member ID validation rules to short lowercase ASCII (`packId` forbids `..` and path separators, `memberId` limited to `[a-z0-9_-]`), for later reuse by C1/D1.
- **Next step B2**: open `drawFrame` in [main.ts](../src/main.ts) along with [bearScene.ts](../src/bearScene.ts), [keyboard.ts](../src/keyboard.ts), [keyProjection.ts](../src/keyProjection.ts) and [mouse.ts](../src/mouse.ts). First extract the device theme (replacing the direct `'一二' | '布布'` (Yier / Bubu) checks in keyboard/projection/click effects) and create `src/characters/builtin/runtime.ts` and `src/characters/runtime.ts`, then replace the `drawFrame` branches section by section in the order "sitting and typing → mouse and desk/chair → gestures → idle and props → entrance/handoff/exit". After each section, run `node scripts/check-character-rendering.mjs --ref aacfdcbb6a1801f0bf1b1790a112e5c480f4cd0b --mode full` to verify 604 frames with 0 differences.

### 2026-12-14 · Design revision · Author-defined behavior

- Clarified that interaction, idle and random actions can all be named and combined freely. Added Section 3.4 plus V3c and V3d, making the author-defined ear-tug, tail-sway and ear-twitch the Phase C acceptance samples. The sample values and fields are drafts.
- This round only updates the plan. The next step is still A1; B3 implements generic trigger scheduling, and C2 and C3 implement changing behavior on the same program by modifying only pack data.

### 2026-12-14 · Design revision · Register actions on demand

- The maintainer confirmed that only typing, mouse, sitting still and blinking are required. Other actions register independently, and zero registration is allowed. With no switching, entrance or exit animation, the transition completes directly. Synced Section 3.3, the task list and the V3-series cases.
- This round only revises the plan. The next step is still A1, first recording the existing behavior of the built-in characters. B3 then verifies on-demand and empty registration, and E1 verifies the Rust exit path in sync.

### 2026-12-14 · A0 done · A1 not started

- The survey baseline is `main@928c139`. Checked [Issue #19](https://github.com/RedIce007/YIERBUBU/issues/19), the memory optimization plan, drawing entry points, settings read/write, menu branches and existing verification scripts. This round only added this document and changed no runtime code.
- [`5ce85a1`](https://github.com/RedIce007/YIERBUBU/commit/5ce85a12c4a2b57e0992d1b8eb629c9d60540514) removed the last two runtime atlases. The `v0.2.0` tag still contains the handoff and exit WebP, so use the pure-Canvas baseline above for comparison.
- openSUSE Tumbleweed / WSL, Node v24.18.1, npm 11.16.0. `node scripts/check-cadence.mjs` passes. `npm run build -- --outDir "$out_dir"` passes in a brand-new temp directory, with Vite processing 42 modules and outputting 0 WebP files. The pre-existing untracked demo videos were left as they were.
- Rust, X11, macOS WKWebView, the whole-character pixel suite and memory tests were not run. On this machine `pkg-config --exists webkit2gtk-4.1` returns 1. External models, pack management and desktop switching are all unimplemented.
- **Next step A1**. Start from the two-version bundling in [check-rendering.sh](../scripts/check-rendering.sh) and the pixel-by-pixel comparison in [render-pixels.js](../scripts/render-pixels.js). First export `src/` at the baseline specified in this section, finish a self-comparison of the two bears sitting still and one detectable test perturbation in the same browser, then extend to V1 and V2. No character business logic is changed in this phase.
