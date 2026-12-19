// Run with: node scripts/check-camera-presence.mjs
// Verifies the camera presence tracker: away/back hysteresis, person-box fallback,
// eating/drinking detection near the mouth with 2-of-3 confirmation, and that objects
// far from the face (a mug on the desk) are ignored.
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['src/presence/presenceTracker.ts'], bundle: true, format: 'esm', write: false,
});
const { PresenceTracker, overlapRatio, mouthRegion } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

const face = { box: { x: 0.35, y: 0.2, w: 0.3, h: 0.35 }, mouth: { x: 0.5, y: 0.47 } };
const cupAtMouth = { label: 'cup', score: 0.7, box: { x: 0.45, y: 0.4, w: 0.12, h: 0.18 } };
const cupOnDesk = { label: 'cup', score: 0.8, box: { x: 0.05, y: 0.85, w: 0.1, h: 0.14 } };
const sandwich = { label: 'sandwich', score: 0.6, box: { x: 0.42, y: 0.42, w: 0.2, h: 0.12 } };
const person = { label: 'person', score: 0.9, box: { x: 0.2, y: 0.1, w: 0.6, h: 0.9 } };

// Geometry helpers.
assert.equal(overlapRatio({ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 1 }), 1);
assert.equal(overlapRatio({ x: 0, y: 0, w: 0.1, h: 0.1 }, { x: 0.5, y: 0.5, w: 0.1, h: 0.1 }), 0);
assert.ok(overlapRatio(cupAtMouth.box, mouthRegion(face)) > 0.9);
assert.equal(overlapRatio(cupOnDesk.box, mouthRegion(face)), 0);

// Away after 12 s with nobody in view; back after 2 consecutive sightings.
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  let update = tracker.push({ at: 1_000, faces: [face], objects: [] });
  assert.deepEqual([update.present, update.changed], [true, false]);
  update = tracker.push({ at: 6_000, faces: [], objects: [] });
  assert.equal(update.present, true);
  update = tracker.push({ at: 12_999, faces: [], objects: [] });
  assert.equal(update.present, true, 'not away before 12 s');
  update = tracker.push({ at: 13_000, faces: [], objects: [] });
  assert.deepEqual([update.present, update.changed], [false, true]);
  update = tracker.push({ at: 14_500, faces: [face], objects: null });
  assert.equal(update.present, false, 'one sighting is not enough');
  update = tracker.push({ at: 16_000, faces: [], objects: [] });
  assert.equal(update.present, false, 'streak broken');
  tracker.push({ at: 17_500, faces: [face], objects: [] });
  update = tracker.push({ at: 19_000, faces: [face], objects: [] });
  assert.deepEqual([update.present, update.changed], [true, true]);
}

// A person box keeps the owner present while looking down (no face).
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  for (let at = 1_000; at <= 30_000; at += 1_000) {
    assert.equal(tracker.push({ at, faces: [], objects: [person] }).present, true);
  }
  const small = { ...person, box: { x: 0.9, y: 0.9, w: 0.05, h: 0.05 } };
  let update;
  for (let at = 31_000; at <= 44_000; at += 1_000) update = tracker.push({ at, faces: [], objects: [small] });
  assert.equal(update.present, false, 'a tiny far-away person does not count');
}

// Drinking needs 2 of the last 3 samples; a mug on the desk is ignored.
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  assert.equal(tracker.push({ at: 1_000, faces: [face], objects: [cupOnDesk] }).activity, null);
  assert.equal(tracker.push({ at: 2_000, faces: [face], objects: [cupOnDesk] }).activity, null);
  assert.equal(tracker.push({ at: 3_000, faces: [face], objects: [cupAtMouth] }).activity, null, 'first sighting only');
  // Face hidden by the cup: the last face (within 3 s) still locates the mouth.
  assert.deepEqual(tracker.push({ at: 4_000, faces: [], objects: [cupAtMouth, person] }).activity,
    { kind: 'drinking', label: 'cup' });
  // Skipped object detection leaves the history alone.
  assert.equal(tracker.push({ at: 4_500, faces: [face], objects: null }).activity, null);
  // The same sip goes on: reported once, not on every frame.
  for (let at = 5_000; at <= 12_000; at += 1_000) {
    assert.equal(tracker.push({ at, faces: [face], objects: [cupAtMouth] }).activity, null, `same sip at ${at}`);
  }
  // Cup down for 3 samples, then a new sip: reported again.
  for (const at of [13_000, 14_000, 15_000]) tracker.push({ at, faces: [face], objects: [cupOnDesk] });
  tracker.push({ at: 16_000, faces: [face], objects: [cupAtMouth] });
  assert.deepEqual(tracker.push({ at: 17_000, faces: [face], objects: [cupAtMouth] }).activity,
    { kind: 'drinking', label: 'cup' }, 'second sip');
  // Holding the cup at chin / chest height between sips is not at the mouth.
  const cupAtChest = { label: 'cup', score: 0.8, box: { x: 0.45, y: 0.62, w: 0.12, h: 0.16 } };
  for (const at of [18_000, 19_000, 20_000]) tracker.push({ at, faces: [face], objects: [cupAtChest] });
  for (let at = 21_000; at <= 30_000; at += 1_000) {
    assert.equal(tracker.push({ at, faces: [face], objects: [cupAtChest] }).activity, null, `cup at chest ${at}`);
  }
}

// Eating, and the person-box head fallback when no face was seen recently.
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  tracker.push({ at: 1_000, faces: [], objects: [person, { ...sandwich, box: { x: 0.4, y: 0.2, w: 0.2, h: 0.1 } }] });
  const update = tracker.push({ at: 2_000, faces: [], objects: [person, { ...sandwich, box: { x: 0.4, y: 0.2, w: 0.2, h: 0.1 } }] });
  assert.deepEqual(update.activity, { kind: 'eating', label: 'sandwich' });
}

// No activity is reported while the owner is away.
{
  const tracker = new PresenceTracker({ awayAfterMs: 1_000 });
  tracker.reset(0);
  tracker.push({ at: 2_000, faces: [], objects: [] });
  assert.equal(tracker.present, false);
  assert.equal(tracker.push({ at: 3_000, faces: [], objects: [cupAtMouth] }).activity, null);
}

// Dozing off (here set to 10 s of closed eyes) with no input; head on the desk keeps it; open eyes twice wake.
{
  const tracker = new PresenceTracker({ asleepAfterMs: 10_000 });
  tracker.reset(0);
  const closed = { ...face, eyesClosed: 0.8 };
  const open = { ...face, eyesClosed: 0.05 };
  let update = tracker.push({ at: 1_000, faces: [closed], objects: [] });
  assert.equal(update.asleep, false);
  update = tracker.push({ at: 5_000, faces: [{ ...face, eyesClosed: 0.45 }], objects: [] });
  assert.equal(update.asleep, false, 'half-closed restarts the count');
  update = tracker.push({ at: 6_000, faces: [closed], objects: [] });
  update = tracker.push({ at: 15_999, faces: [closed], objects: [] });
  assert.equal(update.asleep, false, 'not before 10 s of closed eyes');
  update = tracker.push({ at: 16_000, faces: [closed], objects: [] });
  assert.deepEqual([update.asleep, update.asleepChanged], [true, true]);
  update = tracker.push({ at: 17_000, faces: [], objects: [person] });
  assert.deepEqual([update.present, update.asleep], [true, true], 'head down on the desk');
  update = tracker.push({ at: 18_000, faces: [closed], objects: [cupOnDesk] });
  assert.equal(update.activity, null, 'no snacking while asleep');
  update = tracker.push({ at: 19_000, faces: [open], objects: [] });
  assert.equal(update.asleep, true, 'one open-eyed sample (a blink) is not enough');
  update = tracker.push({ at: 20_000, faces: [open], objects: [] });
  assert.deepEqual([update.asleep, update.asleepChanged], [false, true]);
  // Leaving the desk clears "asleep".
  tracker.push({ at: 31_000, faces: [closed], objects: [] });
  tracker.push({ at: 42_000, faces: [closed], objects: [] });
  assert.equal(tracker.asleep, true);
  for (let at = 43_000; at <= 56_000; at += 1_000) update = tracker.push({ at, faces: [], objects: [] });
  assert.deepEqual([update.present, update.asleep], [false, false]);
}

// Input beats the camera: typing means present and awake. Looking down at the keys (eyes read
// as closed) while typing never becomes "asleep".
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  for (let at = 1_000; at <= 14_000; at += 1_000) tracker.push({ at, faces: [], objects: [] });
  assert.equal(tracker.present, false, 'camera sees nobody');
  let update = tracker.noteInput(14_500);
  assert.deepEqual([update.present, update.changed], [true, true], 'a keypress brings the owner back');
  const typingLookingDown = { ...face, eyesClosed: 0.7, lookingDown: 0.8 };
  for (let at = 15_000; at <= 40_000; at += 1_000) {
    if (at % 3_000 === 0) tracker.noteInput(at);
    update = tracker.push({ at, faces: [typingLookingDown], objects: [] });
    assert.equal(update.asleep, false, `typing at ${at} is not sleeping`);
    assert.equal(update.onPhone, false, `typing at ${at} is not phone time`);
  }
  // Stop typing and keep the eyes shut: not asleep while the last key is under a minute ago…
  for (let at = 41_000; at <= 98_000; at += 1_000) {
    update = tracker.push({ at, faces: [{ ...face, eyesClosed: 0.8 }], objects: [] });
    assert.equal(update.asleep, false, `only ${(at - 39_000) / 1000} s since the last key`);
  }
  // …then asleep (60 s without typing and 20 s of closed eyes).
  update = tracker.push({ at: 100_000, faces: [{ ...face, eyesClosed: 0.8 }], objects: [] });
  assert.equal(update.asleep, true);
  update = tracker.noteInput(100_500);
  assert.deepEqual([update.asleep, update.asleepChanged], [false, true], 'a keypress wakes the owner');
}

// Phone: a phone in view (or eyes down) for 3 of 4 samples, with no input for 5 s.
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  const phone = { label: 'cell phone', score: 0.6, box: { x: 0.4, y: 0.6, w: 0.15, h: 0.2 } };
  tracker.noteInput(500);
  let update;
  for (const at of [1_000, 2_000, 3_000, 4_000]) {
    update = tracker.push({ at, faces: [face], objects: [phone] });
    assert.equal(update.onPhone, false, 'still within 5 s of typing');
  }
  update = tracker.push({ at: 6_000, faces: [face], objects: [phone] });
  assert.deepEqual([update.onPhone, update.onPhoneChanged], [true, true]);
  update = tracker.push({ at: 7_000, faces: [{ ...face, lookingDown: 0.7 }], objects: null });
  assert.equal(update.onPhone, true, 'eyes down keeps it');
  tracker.push({ at: 8_000, faces: [face], objects: [] });
  update = tracker.push({ at: 9_000, faces: [face], objects: [] });
  assert.equal(update.onPhone, true, 'one quiet sample is not enough to stop');
  update = tracker.push({ at: 10_000, faces: [face], objects: [] });
  assert.deepEqual([update.onPhone, update.onPhoneChanged], [false, true]);
  for (const at of [11_000, 12_000, 13_000]) tracker.push({ at, faces: [face], objects: [phone] });
  assert.equal(tracker.onPhone, true);
  update = tracker.noteInput(13_500);
  assert.deepEqual([update.onPhone, update.onPhoneChanged], [false, true], 'typing ends phone time');
}

// Hands: a glass of water the detector barely sees, held at the lips → drinking.
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  const handAtLips = { points: [{ x: 0.5, y: 0.47 }, { x: 0.52, y: 0.55 }, { x: 0.47, y: 0.6 }] };
  const glass = { label: 'wine glass', score: 0.18, box: { x: 0.44, y: 0.38, w: 0.1, h: 0.2 } };
  tracker.push({ at: 1_000, faces: [face], objects: [glass], hands: [handAtLips] });
  const update = tracker.push({ at: 2_000, faces: [face], objects: [glass], hands: [handAtLips] });
  assert.deepEqual(update.activity, { kind: 'drinking', label: 'wine glass' });
  // The same weak glass on the desk with no hand at the mouth is ignored.
  const other = new PresenceTracker();
  other.reset(0);
  other.push({ at: 1_000, faces: [face], objects: [{ ...glass, box: cupOnDesk.box }], hands: [] });
  assert.equal(other.push({ at: 2_000, faces: [face], objects: [{ ...glass, box: cupOnDesk.box }], hands: [] }).activity, null);
}

// Hands: nothing recognisable, head tilted back with a hand at the lips → drinking ("drink").
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  const level = { ...face, noseDrop: 0.2 };
  const tilted = { ...face, noseDrop: 0.12 };
  const handAtLips = { points: [{ x: 0.5, y: 0.47 }] };
  for (let at = 1_000; at <= 5_000; at += 1_000) tracker.push({ at, faces: [level], objects: [], hands: [] });
  tracker.push({ at: 6_000, faces: [tilted], objects: [], hands: [handAtLips] });
  const update = tracker.push({ at: 7_000, faces: [tilted], objects: [], hands: [handAtLips] });
  assert.deepEqual(update.activity, { kind: 'drinking', label: 'drink' });
}

// Hands: repeated hand-to-mouth (chips, fruit) → eating; a chin resting on a hand → nothing.
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  const handAtLips = { points: [{ x: 0.5, y: 0.47 }] };
  const handDown = { points: [{ x: 0.5, y: 0.9 }] };
  const sequence = [handAtLips, handDown, handAtLips, handAtLips, handDown, handAtLips];
  let update;
  const sightings = [];
  sequence.forEach((hand, index) => {
    update = tracker.push({ at: 1_000 * (index + 1), faces: [face], objects: [], hands: [hand] });
    if (update.activity) sightings.push(update.activity);
  });
  assert.ok(sightings.some(activity => activity.kind === 'eating' && activity.label === 'food'), JSON.stringify(sightings));

  const chin = new PresenceTracker();
  chin.reset(0);
  // Under the chin: the face box bottom is 0.55; the lips are at 0.47.
  const handUnderChin = { points: [{ x: 0.5, y: 0.6 }, { x: 0.45, y: 0.66 }] };
  for (let at = 1_000; at <= 20_000; at += 1_000) {
    assert.equal(chin.push({ at, faces: [face], objects: [], hands: [handUnderChin] }).activity, null);
  }
  // A hand resting at the mouth for a long time is one movement, not eating.
  const resting = new PresenceTracker();
  resting.reset(0);
  for (let at = 1_000; at <= 20_000; at += 1_000) {
    assert.equal(resting.push({ at, faces: [face], objects: [], hands: [handAtLips] }).activity, null);
  }
}

// Eyes shut for 3 s (no typing) → nobody watching; open again → watching. Thresholds follow
// the owner's usual open-eye score (a high webcam reads open eyes as ~0.36).
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  const openHigh = { ...face, eyesClosed: 0.36 };
  let update;
  for (let at = 500; at <= 20_000; at += 500) {
    update = tracker.push({ at, faces: [openHigh], objects: at % 1_000 === 0 ? [] : null });
    assert.equal(update.eyesShut, false, '0.36 is this owner\'s open eyes');
  }
  // 0.55 is below their "closed" line (0.36 + 0.22 = 0.58): still open-ish, nothing happens.
  for (let at = 20_500; at <= 26_000; at += 500) update = tracker.push({ at, faces: [{ ...face, eyesClosed: 0.55 }], objects: null });
  assert.equal(update.eyesShut, false);
  const shut = { ...face, eyesClosed: 0.85 };
  update = tracker.push({ at: 26_500, faces: [shut], objects: null });
  update = tracker.push({ at: 29_000, faces: [shut], objects: null });
  assert.equal(update.eyesShut, false, 'not before 3 s');
  update = tracker.push({ at: 29_500, faces: [shut], objects: null });
  assert.deepEqual([update.eyesShut, update.eyesShutChanged, update.asleep], [true, true, false]);
  update = tracker.push({ at: 30_000, faces: [openHigh], objects: null });
  assert.deepEqual([update.eyesShut, update.eyesShutChanged], [false, true], 'eyes open again');
  // Typing with the eyes reading "closed" (looking at the keys) never counts.
  for (let at = 30_500; at <= 40_000; at += 500) {
    tracker.noteInput(at - 100);
    assert.equal(tracker.push({ at, faces: [shut], objects: null }).eyesShut, false);
  }
}

// A hand over the eyes counts as closed eyes, even when the face then disappears.
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  const open = { ...face, eyesClosed: 0.1 };
  for (let at = 500; at <= 3_000; at += 500) tracker.push({ at, faces: [open], objects: [], hands: [] });
  // face box 0.35..0.65 × 0.2..0.55: eyes are around y 0.3
  const handOverEyes = { points: [{ x: 0.42, y: 0.3 }, { x: 0.5, y: 0.31 }, { x: 0.58, y: 0.29 }] };
  let update;
  for (let at = 3_500; at <= 7_000; at += 500) {
    const full = at % 1_000 === 0;
    update = tracker.push({ at, faces: at < 5_000 ? [open] : [], objects: full ? [person] : null, hands: full ? [handOverEyes] : null });
  }
  assert.equal(update.eyesShut, true, 'hand over the eyes for 3 s');
  assert.equal(update.asleep, false, 'covering the eyes is not sleeping');
  assert.equal(update.present, true, 'still at the desk');
  for (let at = 7_500; at <= 9_000; at += 500) update = tracker.push({ at, faces: [open], objects: null, hands: null });
  assert.equal(update.eyesShut, false, 'hand down, eyes open again');
  // A hand at the mouth (eating) is not over the eyes.
  const eater = new PresenceTracker();
  eater.reset(0);
  const handAtMouth = { points: [{ x: 0.5, y: 0.47 }, { x: 0.52, y: 0.5 }] };
  for (let at = 500; at <= 8_000; at += 500) update = eater.push({ at, faces: [open], objects: [], hands: [handAtMouth] });
  assert.equal(update.eyesShut, false);
}

// The owner's report: drank, then it "ate", drank again and it fell asleep after ~10 s.
// Drinking reads as closed eyes (head back, cup over the face) and lost face samples; sips without a
// recognised cup looked like bites. None of that may become sleep, eyes shut or eating.
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  const open = { ...face, eyesClosed: 0.2, noseDrop: 0.2 };
  const drinkingFace = { ...face, eyesClosed: 0.75, noseDrop: 0.12 };
  const handAtLips = { points: [{ x: 0.5, y: 0.47 }, { x: 0.52, y: 0.55 }] };
  const handDown = { points: [{ x: 0.5, y: 0.9 }] };
  tracker.noteInput(0);
  let at = 0;
  const step = (faces, objects, hands) => { at += 500; return tracker.push({ at, faces, objects, hands }); };
  for (let i = 0; i < 20; i++) step([open], i % 2 ? null : [], i % 2 ? null : [handDown]);
  const kinds = [];
  // Sip 1: cup recognised, eyes read closed, face sometimes lost.
  for (let i = 0; i < 12; i++) {
    const full = i % 2 === 0;
    const update = step(i % 3 === 2 ? [] : [drinkingFace], full ? [cupAtMouth] : null, full ? [handAtLips] : null);
    if (update.activity) kinds.push(update.activity.kind);
    assert.equal(update.asleep || update.eyesShut, false, `sip 1 at ${at}`);
  }
  for (let i = 0; i < 6; i++) step([open], i % 2 ? null : [], i % 2 ? null : [handDown]);
  // Sip 2: the cup is not recognised this time, only the hand at the lips.
  for (let i = 0; i < 16; i++) {
    const full = i % 2 === 0;
    const update = step(i % 3 === 2 ? [] : [drinkingFace], full ? [] : null, full ? [handAtLips] : null);
    if (update.activity) kinds.push(update.activity.kind);
    assert.equal(update.asleep || update.eyesShut, false, `sip 2 at ${at}`);
  }
  // Put the cup down, sit still without typing for a while: still awake.
  for (let i = 0; i < 30; i++) {
    const update = step([open], i % 2 ? null : [], i % 2 ? null : [handDown]);
    assert.equal(update.asleep || update.eyesShut, false, `after drinking at ${at}`);
  }
  assert.deepEqual(kinds, ['drinking', 'drinking'], 'two sips → exactly two drinks');
}

// Smiles: held for two samples to count, two calm samples to end; not while sipping or chewing.
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  const smiling = { ...face, eyesClosed: 0.2, smile: 0.8 };
  const calm = { ...face, eyesClosed: 0.2, smile: 0.1 };
  let update = tracker.push({ at: 500, faces: [smiling], objects: null });
  assert.equal(update.smiling, false, 'one frame is not a smile yet');
  update = tracker.push({ at: 1_000, faces: [smiling], objects: null });
  assert.deepEqual([update.smiling, update.smilingChanged], [true, true]);
  update = tracker.push({ at: 1_500, faces: [{ ...calm, smile: 0.4 }], objects: null });
  assert.equal(update.smiling, true, 'fading a little keeps it');
  tracker.push({ at: 2_000, faces: [calm], objects: null });
  update = tracker.push({ at: 2_500, faces: [calm], objects: null });
  assert.deepEqual([update.smiling, update.smilingChanged], [false, true]);
  // Sipping (cup at the mouth) can look like a smile: ignored.
  const sipper = new PresenceTracker();
  sipper.reset(0);
  for (let at = 500; at <= 5_000; at += 500) {
    update = sipper.push({ at, faces: [smiling], objects: at % 1_000 === 0 ? [cupAtMouth] : null });
    assert.equal(update.smiling, false, `sipping at ${at}`);
  }
}

// Looking down (reading, phone, keyboard) makes the lids read as closed: never dozing off.
{
  const tracker = new PresenceTracker();
  tracker.reset(0);
  const readingDown = { ...face, eyesClosed: 0.8, lookingDown: 0.7 };
  let update;
  for (let at = 500; at <= 180_000; at += 500) {
    update = tracker.push({ at, faces: [readingDown], objects: null });
    assert.equal(update.asleep, false, `reading at ${at}`);
    assert.equal(update.eyesShut, false, `reading at ${at}`);
  }
  // Real closed eyes (not looking down) for 20 s, no typing for a minute: dozed off.
  const shut = { ...face, eyesClosed: 0.85, lookingDown: 0.2 };
  for (let at = 180_500; at <= 200_500; at += 500) update = tracker.push({ at, faces: [shut], objects: null });
  assert.equal(update.asleep, true);
}

console.log('camera presence checks passed');
