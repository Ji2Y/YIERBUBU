# YIERBUBU Character Pack Format Specification (v1)

> Status: v1 specification (frontend validation: [schema.ts](../src/characters/vector/schema.ts); Rust-side validation: [validator.rs](../src-tauri/src/character_packs/validator.rs); hands-on tutorial for users and authors: [Character Pack Guide for Users and Authors](character-pack-guide.md); copyable sample pack: [examples/character-packs/sprouts-starter/](../examples/character-packs/sprouts-starter/); offline validation and packing command: `node scripts/ybpack.mjs`).

## 1. Container and Directory Structure

A `.ybpack` is a standard ZIP archive read locally and offline. It **contains and executes no JS, WASM, CSS, HTML, or dynamic libraries**.

Only whitelisted entries are allowed at the root:

```text
<pack>.ybpack
├── manifest.json         # Required: pack manifest and member action/handover declarations
├── characters/
│   ├── a.json            # Vector model of member 1; file name is up to you
│   └── b.json            # Vector model of member 2; file name is up to you
└── LICENSE.txt           # Optional: plain-text license
```

- Absolute paths, parent-directory traversal (`..`), symlinks, nested archives, duplicate entries, and undeclared files are rejected.
- Exactly one pair (2) of members is supported. Each member **only needs to support typing, mouse feedback, sitting still, and blinking**; all optional actions, hit areas, and handovers can be omitted (equivalent to empty arrays).

## 2. Resource Limits (Initial Trial Budget)

| Limit | Maximum | Error code |
| --- | --- | --- |
| Archive size | 4 MiB | `ERR_LIMIT_EXCEEDED` |
| Total extracted bytes | 16 MiB | `ERR_LIMIT_EXCEEDED` |
| `manifest.json` size | 64 KiB | `ERR_LIMIT_EXCEEDED` |
| JSON nesting depth | 16 levels | `ERR_MAX_DEPTH_EXCEEDED` |
| Layers per member | 128 | `ERR_LIMIT_EXCEEDED` |
| Shapes per layer | 128 | `ERR_LIMIT_EXCEEDED` |
| Total path commands per member | 20,000 | `ERR_LIMIT_EXCEEDED` |
| Hit areas / actions per member | 32 / 64 | `ERR_LIMIT_EXCEEDED` |
| Bindings / tracks / keyframes per action | 32 / 32 / 256 | `ERR_LIMIT_EXCEEDED` |
| Maximum absolute coordinate value | 10,000 | `ERR_OUT_OF_RANGE` |

## 3. `manifest.json` Fields

```json
{
  "apiVersion": 1,
  "id": "example.sprouts",
  "name": "Sprout Duo",
  "version": "1.0.0",
  "author": "YIERBUBU Examples",
  "members": [
    {
      "id": "leaf",
      "name": "Leaf",
      "model": "characters/a.json",
      "actions": []
    },
    {
      "id": "bud",
      "name": "Bud",
      "model": "characters/b.json"
    }
  ],
  "handoffs": []
}
```

- `apiVersion`: must be the integer `1`.
- `id`: short lowercase ASCII (`^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$`; `..` and path separators are forbidden). It **must not start with `builtin.`** (reserved for built-in packs).
- `members`: an array of length 2. Each member contains:
  - `id`: short lowercase ASCII (`^[a-z0-9](?:[a-z0-9_-]{0,30}[a-z0-9])?$`), unique within the pack.
  - `name`: non-empty plain-text display name (duplicates are allowed; it is never used for logic branching).
  - `model`: relative path, must match `characters/<name>.json`. The file name stem may only contain lowercase ASCII letters, digits, underscores, and hyphens. Every model file in the archive must be declared by a member.
  - `actions` (optional; omitting is equivalent to `[]`): list of registered actions, see section 5.
- `handoffs` (optional; omitting is equivalent to `[]`): list of directed handovers `{ from, to, behavior }`. When a direction is not declared, the switch happens immediately with no waiting and no transition.

## 4. Vector Models `characters/a.json` and `characters/b.json`

Models are defined in an author-defined local coordinate system. The host maps them uniformly to the standard `600 × 500` pet scene using `viewBox`, `seat`, and `scale`, so the seated anchor does not drift under the 87/98/104/108-key layouts or in either orientation.

| Field | Type and constraints | Description |
| --- | --- | --- |
| `viewBox` | `[minX, minY, width, height]` | Local bounding box; `width > 0`, `height > 0` |
| `seat` | `{ x, y }` | Seated anchor in the local coordinate system, mapped to the fixed seated base point `(300, 318)` behind the desk |
| `scale` | `number ∈ (0, 20]` | Uniform scale from local units to scene pixels |
| `deviceTheme` | `'warm' \| 'cool'` (optional) | Optional keyboard & mouse color theme; if omitted, member 1 defaults to `warm` and member 2 to `cool` |
| `palette` | `Record<string, HexColor>` | Color table; only `#RGB` / `#RRGGBB` / `#RRGGBBAA` are accepted |
| `layers` | `VectorLayer[]` | Drawing layers. Each layer has a unique `id`, a depth `z` (`behindDesk` / `front` / `overlay`), an optional transform origin `pivot: [x, y]`, and `shapes[]` |
| `anchors` | `{ leftShoulder, rightShoulder, leftEye, rightEye, leftPalmOrigin, rightPalmOrigin }` | Shoulder, eye, and palm anchors for left and right (local coordinates) |
| `arms` | `{ width, maxReach, fill, stroke?, strokeWidth?, pawRadius?, leftPawShapes?, rightPawShapes? }` | Forearms are generated in real time by the engine from the shoulder to the keyboard/mouse target and stretch only up to `maxReach` so they never detach; paws use `leftPawShapes`/`rightPawShapes` or the default round paw |
| `eyes` | `{ radiusX, radiusY, color, highlightColor?, gazeRange?, blinkIntervalMs?, blinkDurationMs? }` (optional) | Eye shape, subtle gaze movement, and automatic blink rhythm |
| `hitAreas` | `{ id, layerId?, commands }[]` (optional) | Hit paths only for registered gesture areas. If `layerId` is given, the hit area follows that layer's transform in real time |

### Path Command Arrays (v1 Whitelist)

Every path must start with `["M", x, y]` and contain at least one drawing segment (`L`/`Q`/`C`). The first version supports only absolute-coordinate commands:

- `["M", x, y]`
- `["L", x, y]`
- `["Q", cx, cy, x, y]`
- `["C", c1x, c1y, c2x, c2y, x, y]`
- `["Z"]`

## 5. Actions and Data-Driven Behaviors

All action IDs, hit-area IDs, and layer IDs are named freely by the author; the host does not branch on names.

### Triggers `triggers[]`

- **Pointer gesture**: `{ "type": "pointer", "area": "<hitAreaId>", "gesture": "click" | "hold" | "drag" }`(`area` must exist in the model's `hitAreas`). When several gestures are registered on the same hit area, holding for 400 ms triggers a long press, moving at least 4 CSS pixels before that triggers a drag, and a short press followed by release triggers a click.
- **Right-click menu**: `{ "type": "menu", "label"?: "Display name" }`
- **Idle**: `{ "type": "idle", "afterMs": 60000, "priority"?: 1, "loop"?: true }`
- **Random**: `{ "type": "random", "intervalMs": 15000, "chance": 0.2, "weight"?: 1, "cooldownMs"?: 45000 }`
- **Rest reminder**: `{ "type": "restReminder", "phase": "start" | "acknowledge" }`
- **Entrance / exit**: `{ "type": "entrance" }` / `{ "type": "exit" }`

### Behavior `behavior`

Targets always use the form `"<layerId>.<property>"`. `layerId` must exist in the model's `layers`, and `property` supports:
`x`, `y`, `rotationDeg`, `scaleX`, `scaleY`, `opacity`.

1. **Pointer-driven** (only with `pointer` triggers):
   ```json
   {
     "bindings": [
       { "input": "drag.dy", "range": [-40, 0], "target": "ear.scaleY", "values": [1.35, 1] },
       { "input": "drag.dx", "range": [-30, 30], "target": "ear.rotationDeg", "values": [-18, 18] }
     ],
     "release": { "durationMs": 240, "easing": "spring" }
   }
   ```
   - `input` supports `drag.dx`, `drag.dy`, and `drag.distance` (in model-local coordinates). Values outside the range are clamped to the endpoints, and values inside are linearly interpolated.
   - `release.easing` supports `linear`, `easeOut`, and `spring`.

2. **Time-keyframe-driven**:
   ```json
   {
     "target": "tail.rotationDeg",
     "keyframes": [[0, 0], [600, 15], [1200, 0]],
     "loop": true
   }
   ```
   Or use multiple tracks `{ "tracks": [{ "target": "...", "keyframes": [...] }], "loop": false }`. Keyframe timestamps must be non-negative and monotonically non-decreasing.

## 6. Optional Advanced Extension Fields (Stage G, Backward Compatible with v1)

All of the following fields are optional extensions; when they are not declared, the behavior and validation results of existing v1 packs remain 100% unchanged:

- **G1 Local control-point deformation and topology-matched interpolation**:
  - `layers[].deformers[]`: `{ id, shapeIndex, maxOffset?(<=200), points: [{ commandIndex, coordIndex, weightX?, weightY? }] }`; supports targets `"<layerId>.deform.<deformerId>.dx"` / `".dy"`, enabling soft eight-direction pulling and spring-back on any body part.
  - `layers[].shapes[].morphTargets`: `Record<name, PathCommand[]>`, which must match the base `commands` exactly in length and command sequence (otherwise `ERR_MORPH_TOPOLOGY_MISMATCH` is reported); supports the target `"<layerId>.morph.<name>"` (`0..1`).
- **G2 Props and hand override**:
  - `anchors.mouth`, `anchors.custom` (up to 16 custom anchors), and `props[]` (up to 16 props, with `id`, `z`, `anchor`, `pivot`, `defaultVisible`, `shapes`; counted toward the 20,000-command limit).
  - Supports targets `"prop.<propId>.<x|y|rotationDeg|scaleX|scaleY|opacity|visible>"` and `"hand.<left|right>.<x|y|blend>"`; when the action ends or is interrupted early by keyboard/mouse input, props are hidden automatically and paw control is returned.
- **G3 Entrance/exit and paired-handover extensions**:
  - Timeline actions and `handoffs[]` can optionally declare `durationMs` (`<= 10000`), `maxFrames` (`<= 600`, a low-power / frame-stepping budget), `holdIntervals` (up to 16 ordered freeze-frame intervals `[startMs, endMs]`), and `mirrorOnFlip` (mirror when facing the opposite direction, default `true`).
  - `handoffs[]` can optionally declare `partnerBehavior` (a synchronized timeline for the target member `to`), supporting direction-specific two-character compositions; the Rust exit path computes its timeout budget from the member's declared `exit` `durationMs`.

## 7. Stable Error Codes

The Rust validator (D1/G) and the frontend validator share the following stable error codes and exact `field` paths:

`ERR_INVALID_TYPE`, `ERR_UNSUPPORTED_API_VERSION`, `ERR_INVALID_PACK_ID`, `ERR_RESERVED_PACK_ID`, `ERR_INVALID_MEMBER_ID`, `ERR_DUPLICATE_MEMBER_ID`, `ERR_INVALID_MEMBER_COUNT`, `ERR_INVALID_MODEL_PATH`, `ERR_MISSING_MODEL`, `ERR_INVALID_NUMBER`, `ERR_OUT_OF_RANGE`, `ERR_INVALID_COLOR`, `ERR_UNKNOWN_PALETTE_COLOR`, `ERR_DUPLICATE_ID`, `ERR_INVALID_PATH_COMMAND`, `ERR_EMPTY_CONTOUR`, `ERR_LIMIT_EXCEEDED`, `ERR_UNKNOWN_LAYER`, `ERR_UNKNOWN_HIT_AREA`, `ERR_UNSUPPORTED_PROPERTY`, `ERR_INVALID_TRIGGER`, `ERR_INVALID_BEHAVIOR`, `ERR_UNSORTED_KEYFRAMES`, `ERR_INVALID_HANDOFF`, `ERR_MAX_DEPTH_EXCEEDED`, `ERR_MORPH_TOPOLOGY_MISMATCH`.
