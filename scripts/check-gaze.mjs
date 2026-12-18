// Run with: node scripts/check-gaze.mjs
// Verifies the webcam gaze model: fitting a calibration, predicting where the owner looks,
// passive click samples, save/restore, the "looking at the pet" margin and calibration spots.
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const { outputFiles } = await build({ entryPoints: ['src/presence/gaze.ts'], bundle: true, format: 'esm', write: false });
const { GazeModel, isLookingAt, calibrationTargets } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

// Fake owner: looking at screen point (x, y) turns the head and eyes in proportion, plus noise.
let seed = 7;
const noise = (amount) => { seed = (seed * 16807) % 2147483647; return ((seed / 2147483647) - 0.5) * 2 * amount; };
const featuresFor = ({ x, y }) => ({
  yaw: (x - 1200) / 4000 + noise(0.004),
  pitch: 0.55 + (y - 700) / 6000 + noise(0.004),
  eyeX: 0.5 + (x - 1200) / 9000 + noise(0.003),
  eyeY: (y - 700) / 20000 + noise(0.001),
  faceX: 0.5 + noise(0.002),
  faceY: 0.45 + noise(0.002),
  faceSize: 0.12 + noise(0.001),
});

const monitors = [{ x: 0, y: 0, width: 1728, height: 1117 }, { x: -1200, y: -400, width: 1080, height: 1920 }];
const targets = calibrationTargets(monitors);
assert.equal(targets.length, 8, 'five spots on the bigger screen, three on the other');
const inside = (m, t) => t.x >= m.x && t.x <= m.x + m.width && t.y >= m.y && t.y <= m.y + m.height;
assert.deepEqual(monitors.map(m => targets.filter(t => inside(m, t)).length).sort(), [3, 5], 'every screen gets spots');

const model = new GazeModel();
assert.equal(model.ready, false);
assert.equal(model.predict(featuresFor({ x: 0, y: 0 })), null);
const samples = targets.flatMap(target => [0, 1, 2].map(() => ({ features: featuresFor(target), target })));
assert.equal(model.setCalibration(samples), true);
assert.ok(model.ready);
assert.equal(model.calibrationTargets, 8);
assert.ok(model.error < 40, `fit error ${model.error}`);

// Predictions land close to where the owner looks, on either screen.
for (const point of [{ x: 300, y: 200 }, { x: 1500, y: 900 }, { x: -700, y: 500 }]) {
  const predicted = model.predict(featuresFor(point));
  assert.ok(Math.hypot(predicted.x - point.x, predicted.y - point.y) < 80, `${JSON.stringify(point)} → ${JSON.stringify(predicted)}`);
}

// Looking at the pet, wherever it is.
const pet = { x: 1300, y: 750, width: 336, height: 280 };
const petCenter = { x: pet.x + pet.width / 2, y: pet.y + pet.height / 2 };
assert.ok(isLookingAt(model.predict(featuresFor(petCenter)), pet, model.error));
assert.ok(!isLookingAt(model.predict(featuresFor({ x: 300, y: 200 })), pet, model.error), 'the document on the left is not the pet');
const movedPet = { x: -900, y: 300, width: 336, height: 280 };
assert.ok(isLookingAt(model.predict(featuresFor({ x: -730, y: 440 })), movedPet, model.error), 'pet moved to the side screen');
assert.ok(!isLookingAt(model.predict(featuresFor(petCenter)), movedPet, model.error));

// Save / restore.
const restored = GazeModel.fromJSON(JSON.parse(JSON.stringify(model)));
assert.ok(restored.ready);
const sameLook = featuresFor(petCenter);
const a = model.predict(sameLook);
const b = restored.predict(sameLook);
assert.ok(Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6);
assert.equal(GazeModel.fromJSON({ samples: [{ features: { yaw: NaN }, target: { x: 0, y: 0 } }] }).ready, false, 'bad data is ignored');

// Clicks alone can calibrate once they cover a few places.
const clicks = new GazeModel();
for (const point of [{ x: 200, y: 200 }, { x: 1500, y: 200 }, { x: 800, y: 900 }, { x: 200, y: 900 }, { x: 1500, y: 950 }, { x: 900, y: 400 }]) {
  clicks.addClick(featuresFor(point), point);
}
assert.ok(clicks.ready, 'six clicks in different places are enough');
assert.equal(clicks.calibrationTargets, 0);

// Margin grows with model error but stays bounded.
assert.ok(isLookingAt({ x: pet.x - 100, y: pet.y }, pet, null));
assert.ok(!isLookingAt({ x: pet.x - 500, y: pet.y }, pet, 10_000), 'margin capped at 400 px');

console.log('gaze checks passed');
