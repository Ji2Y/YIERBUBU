# YIERBUBU Character Pack Guide for Users and Authors (`.ybpack`)

> For format fields and the full list of error codes, see the [Character Pack Format Specification](character-pack-format.md). Before releasing, also check the [Release Guide](release-guide.md).

---

## Part 1: For Users: Import, Switch, Upgrade, and Uninstall

### 1. Importing and Enabling a Character Pack

1. Right-click the pet (or use the system tray / menu bar) and open **Settings…**.
2. In the **Character Packs** section at the bottom of the Settings page, click **Import .ybpack** and pick a local `.ybpack` file in the system file picker.
3. After a successful import, the list shows the pack's name, version, author, the two member buttons, and tags for the supported action capabilities.
4. Click either member button to switch. The main window first compiles the pack offline and does a trial render; once that succeeds it saves the choice and updates the right-click menu. If the pet is currently hidden, Settings shows "Takes effect once the pet is shown", and the switch completes automatically when the pet is shown again.

> **Security note**: The app stores a validated copy in its own app data directory (`character-packs/`) and **never modifies or deletes your original `.ybpack` file**. A character pack contains only pure vector and action data; it does not run any scripts, web pages, or plugin code.

### 2. Switching Within a Pack and Back to Built-In

- **Switch within a pack**: Right-click the pet and choose the switch item at the top (for example "Hand Over to Bud") to swap between the partners of the current pack. If the author did not declare a handover animation, the switch completes immediately with no extra wait.
- **Switch back to built-in any time**: Click **Switch Back to Built-In** on the Settings page, or simply pick the "Yier / Bubu" radio button at the top.
- **Browser preview mode**: When you run `npm run dev` to preview the web page without launching the Tauri desktop app, only the built-in characters are shown, and the unavailable import button is hidden.

### 3. Uninstalling and Updating Over an Existing Pack

- **Safeguards**: Built-in packs cannot be uninstalled, and the external pack **currently in use** cannot be uninstalled directly (its button reads "In Use"). Switch to a built-in character or another pack first, then click **Uninstall**.
- **Installing a newer version of the same pack**: The first release refuses by default to overwrite an installed pack with the same ID. Switch away and uninstall the old version before importing the new one.

### 4. Upgrading Old Settings and Fallback on Errors

- When upgrading from an older version (which only recorded "Yier / Bubu"), the app automatically keeps the existing built-in character and all settings such as window position, opacity, keyboard layout, and rest reminder.
- If on restart the last-used external pack has been removed or its files on disk are corrupted, the app automatically falls back to the last-used built-in character and shows a notice on the Settings page. **Your other preferences and window position are not cleared**, and other correctly installed packs are unaffected.

---

## Part 2: For Authors: Build and Validate a `.ybpack` from Scratch

The repository provides an original sample pack directory you can copy and modify directly: [examples/character-packs/sprouts-starter/](../examples/character-packs/sprouts-starter/).

### 1. Directory Structure

Each character pack contains **one pair (2) of characters** and allows only the following whitelisted files:

```text
my-pack/
├── manifest.json         # Required: pack metadata, two members, optional actions and handovers
├── characters/
│   ├── a.json            # Required: vector model of member 1 (file name is up to you, but must be declared in manifest.members)
│   └── b.json            # Required: vector model of member 2 (file name is up to you, but must be declared in manifest.members)
└── LICENSE.txt           # Optional: plain-text open-source / license terms
```

> A pack is valid with only the four basic behaviors **typing, mouse feedback, sitting still, and blinking**. Gestures, menus, idle, random, entrance, exit, and handover behaviors are all registered on demand and can be omitted entirely (a pack with zero registrations works too).

### 2. Coordinate System and Layer Occlusion Diagram

Authors only need to draw in their own local `viewBox` coordinate system. The host uses `seat` and `scale` to align the seated anchor point to the desk scene at `(300, 318)` automatically, so nothing drifts under the 87/98/104/108-key layouts or in either orientation:

```text
Local coordinates (e.g. viewBox = [0, 0, 240, 200], scale = 2)
  (0, 0) ─────────────────────────► +X
    │        ┌───────────────┐
    │        │  head / ear   │   z: "front"    (main body, head, facial features)
    │        │ (leftEye/right│
    │        │  Eye blink/gaze)│
    │    leftShoulder   rightShoulder  ──► arms auto-connect to keycaps/mouse (limited by maxReach so they never break)
    │        │   seat (x,y)  │   ──► mapped to (300, 318) in the standard 600×500 scene
    ▼ +Y     └───────────────┘

Actual draw order (back to front):
  1. Chair back and seat cushion
  2. Model layers with z: "behindDesk" (tail, lower body, etc.)
  3. Desk, keyboard, mouse, and perspective key projection (colors follow deviceTheme: "warm" | "cool")
  4. Model layers with z: "front" (head, ears, expressions, decorations)
  5. Live arms and paws (leftPawShapes / rightPawShapes)
  6. Model layers with z: "overlay" (foreground effects/decorations)
```

### 3. Quick Walkthrough: Rename, Reshape, Validate, and Pack

Run from the repo root (requires Node.js ≥ 22; run `npm install` first if this is your first time):

```bash
# 1. Copy the official sample pack to any working directory
cp -r examples/character-packs/sprouts-starter ./my-clover-pack

# 2. Edit ./my-clover-pack/manifest.json:
#    - Change id (short lowercase ASCII, must not start with builtin., e.g. "author.clover")
#    - Change name / author / members[].id / members[].name
#    Edit ./my-clover-pack/characters/a.json and b.json:
#    - Adjust palette colors and layers[].shapes[].commands outline paths (absolute commands M/L/Q/C/Z)

# 3. Validate the directory offline (same v1 validation rules and budget limits as the client)
node scripts/ybpack.mjs validate ./my-clover-pack

# 4. Validate and pack into a .ybpack file
node scripts/ybpack.mjs pack ./my-clover-pack -o ./author.clover-1.0.0.ybpack

# 5. Run a full offline validation again on the generated .ybpack archive (including ZIP whitelist and byte limits)
node scripts/ybpack.mjs validate ./author.clover-1.0.0.ybpack
```

You can also use `npm run ybpack:validate -- <path>` and `npm run ybpack:pack -- <directory> -o <output.ybpack>`.

Once packing succeeds, open the YIERBUBU desktop app → **Settings… → Import .ybpack** to go through the full flow of import, switching, restart recovery, and uninstall.

---

## Part 3: Tutorial: Custom Interaction, Idle, and Random Behaviors

All action IDs, hit-area IDs, and layer IDs are named freely by the author; the host does not hard-code any branches by name. Layer transform properties all take the form `"<layerId>.<property>"` and support `x`, `y`, `rotationDeg`, `scaleX`, `scaleY`, and `opacity`.

### 1. Custom Pointer-Drag Interaction (Example: Tugging an Ear)

Step 1: In the model file (e.g. `characters/a.json`), declare a clickable/draggable hit area in `hitAreas`, and bind a `layerId` so the hit area follows the layer's transform:

```json
"hitAreas": [
  {
    "id": "tip",
    "layerId": "ear",
    "commands": [
      ["M", 156, 66],
      ["Q", 184, 18, 204, 34],
      ["Q", 198, 66, 168, 76],
      ["Z"]
    ]
  }
]
```

Step 2: In the member's `actions` in `manifest.json`, register a `pointer` trigger and the parameter bindings:

```json
{
  "id": "tug",
  "label": "Tug Ear",
  "triggers": [{ "type": "pointer", "area": "tip", "gesture": "drag" }],
  "behavior": {
    "bindings": [
      { "input": "drag.dy", "range": [-40, 0], "target": "ear.scaleY", "values": [1.35, 1] },
      { "input": "drag.dx", "range": [-30, 30], "target": "ear.rotationDeg", "values": [-18, 18] }
    ],
    "release": { "durationMs": 240, "easing": "spring" }
  }
}
```

- `input` supports `drag.dx`, `drag.dy`, and `drag.distance` (in model-local coordinates); values outside `range` are clamped to the endpoints.
- On release, window blur, or switching members, the state springs back and is cleaned up according to `release` (`spring` / `easeOut` / `linear`).

### 2. Custom Idle Action (Example: Wag the Tail After 60 Seconds of Stillness)

```json
{
  "id": "sway",
  "label": "Wag Tail",
  "triggers": [{ "type": "idle", "afterMs": 60000, "priority": 1, "loop": true }],
  "behavior": {
    "target": "tail.rotationDeg",
    "keyframes": [[0, 0], [600, 15], [1200, 0]],
    "loop": true
  }
}
```

- Typing or moving the mouse automatically interrupts the idle loop; if you do not need an idle action, simply omit it.

### 3. Custom Random Action (Example: Occasionally Twitch an Ear on a Timer)

```json
{
  "id": "flick",
  "label": "Twitch Ear",
  "triggers": [
    {
      "type": "random",
      "intervalMs": 15000,
      "chance": 0.2,
      "weight": 1,
      "cooldownMs": 45000
    }
  ],
  "behavior": {
    "target": "ear.rotationDeg",
    "keyframes": [[0, 0], [80, -12], [160, 0]]
  }
}
```

- Idle and random behaviors are fully independent. You can register just one or several at once (multi-track actions can use the `behavior.tracks` array).

### 4. Custom Right-Click Menu Actions and Optional Handover

- **Right-click menu actions**: Declare `{ "type": "menu", "label": "Nod" }` in `triggers`. If a member has no `menu` triggers at all, the right-click menu automatically hides the "Interact" submenu and shrinks the window width.
- **Directed handover animation**: Add `{ "from": "leaf", "to": "bud", "behavior": { ... } }` to the top-level `handoffs` in `manifest.json`. Directions that are not declared (such as `bud -> leaf`) switch instantly.

---

## Part 4: Troubleshooting Validation Errors

| Error code | Common cause | Fix |
| --- | --- | --- |
| `ERR_RESERVED_PACK_ID` | Pack ID starts with `builtin.` | Use your own prefix, such as `yourname.pack` |
| `ERR_ARCHIVE_ENTRY` | Contains files outside the whitelist (such as `.DS_Store`, PNGs, subdirectories, symlinks) | Keep only `manifest.json`, `characters/*.json`, and the optional `LICENSE.txt` |
| `ERR_INVALID_PATH_COMMAND` | Used `H`/`V`/`A` or relative commands `m`/`l` | The first release supports only the absolute commands `M`, `L`, `Q`, `C`, `Z` |
| `ERR_EMPTY_CONTOUR` | The path has only `M` / `Z` and no actual drawing segment | Include at least one `L`/`Q`/`C` command |
| `ERR_UNKNOWN_PALETTE_COLOR` | A layer references a color name not defined in `palette` | Add the `#RGB`/`#RRGGBB`/`#RRGGBBAA` definition to `palette` |
| `ERR_UNKNOWN_LAYER` / `ERR_UNKNOWN_HIT_AREA` | An action is bound to a layer or hit-area ID that does not exist | Check the spelling of `layers[].id` and `hitAreas[].id` |
| `ERR_UNSORTED_KEYFRAMES` | Keyframe timestamps are negative or go backwards | Order them monotonically non-decreasing in time, starting from `0` |
| `ERR_LIMIT_EXCEEDED` | Exceeds the limits of 4 MiB archive / 16 MiB extracted / 64 KiB manifest / 128 layers / 20,000 path commands | Merge redundant path segments or remove unneeded layers |
