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
  assert.deepEqual(tracker.push({ at: 5_000, faces: [face], objects: [cupAtMouth] }).activity,
    { kind: 'drinking', label: 'cup' });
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

console.log('camera presence checks passed');
