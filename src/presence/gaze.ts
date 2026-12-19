// Webcam gaze estimation, good enough to tell "looking at the pet" from "looking elsewhere".
//
// A webcam cannot know where the screens are, so we learn it: during calibration (and every time
// the owner clicks the pet) we pair what the face looks like (head turn, iris position…) with the
// point on screen they are looking at, and fit a small linear model (ridge regression) per axis.
// Screen points are in logical desktop coordinates, so the pet can be anywhere on any monitor.

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

/** What the eyes and head are doing in one frame. All are plain numbers derived from face landmarks. */
export interface GazeFeatures {
  /** Head turn: nose tip left/right of the eye midpoint, in eye-distance units. */
  yaw: number;
  /** Head tilt: nose tip below the eye line, in eye-distance units. */
  pitch: number;
  /** Irises within the eye openings, horizontally (0 = one corner, 1 = the other). */
  eyeX: number;
  /** Irises above/below the eyelid midline, in eye-distance units. */
  eyeY: number;
  /** Where the face is in the frame (leaning left/right/up/down shifts the gaze too). */
  faceX: number;
  faceY: number;
  /** Eye distance in the frame: closer to the screen = bigger. */
  faceSize: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface GazeSample {
  features: GazeFeatures;
  target: ScreenPoint;
  /** Calibration samples count more than passive ones (clicks). */
  weight: number;
  source: 'calibration' | 'click';
}

const featureKeys: readonly (keyof GazeFeatures)[] = ['yaw', 'pitch', 'eyeX', 'eyeY', 'faceX', 'faceY', 'faceSize'];
const ridge = 0.05;
const maxClickSamples = 40;
const minSamples = 6;
const minTargets = 3;

/** Face mesh indices (478-point model incl. irises). */
const index = {
  noseTip: 1,
  rightEyeOuter: 33, rightEyeInner: 133, rightUpperLid: 159, rightLowerLid: 145, rightIris: 468,
  leftEyeInner: 362, leftEyeOuter: 263, leftUpperLid: 386, leftLowerLid: 374, leftIris: 473,
} as const;

export function gazeFeatures(landmarks: readonly NormalizedLandmark[]): GazeFeatures | null {
  if (landmarks.length < 478) return null;
  const p = (i: number) => landmarks[i]!;
  const rOut = p(index.rightEyeOuter);
  const rIn = p(index.rightEyeInner);
  const lIn = p(index.leftEyeInner);
  const lOut = p(index.leftEyeOuter);
  const eyeDistance = Math.hypot(lOut.x - rOut.x, lOut.y - rOut.y);
  if (eyeDistance < 1e-4) return null;
  const mid = { x: (rOut.x + lOut.x) / 2, y: (rOut.y + lOut.y) / 2 };
  const nose = p(index.noseTip);
  const ratio = (iris: NormalizedLandmark, a: NormalizedLandmark, b: NormalizedLandmark) => {
    const span = b.x - a.x;
    return Math.abs(span) < 1e-5 ? 0.5 : (iris.x - a.x) / span;
  };
  // Both measured from the image-left corner to the image-right corner of each eye.
  const eyeX = (ratio(p(index.rightIris), rOut, rIn) + ratio(p(index.leftIris), lIn, lOut)) / 2;
  const lidMid = (upper: number, lower: number) => (p(upper).y + p(lower).y) / 2;
  const eyeY = ((p(index.rightIris).y - lidMid(index.rightUpperLid, index.rightLowerLid))
    + (p(index.leftIris).y - lidMid(index.leftUpperLid, index.leftLowerLid))) / 2 / eyeDistance;
  return {
    yaw: (nose.x - mid.x) / eyeDistance,
    pitch: (nose.y - mid.y) / eyeDistance,
    eyeX,
    eyeY,
    faceX: mid.x,
    faceY: mid.y,
    faceSize: eyeDistance,
  };
}

/** Solve A·x = b (small dense system) with Gaussian elimination and partial pivoting. */
function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(m[row]![col]!) > Math.abs(m[pivot]![col]!)) pivot = row;
    if (Math.abs(m[pivot]![col]!) < 1e-12) return null;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = m[row]![col]! / m[col]![col]!;
      for (let k = col; k <= n; k++) m[row]![k]! -= factor * m[col]![k]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

interface Fit {
  mean: number[];
  scale: number[];
  wx: number[];
  wy: number[];
  /** Root-mean-square error on the samples it was fitted to, in logical pixels. */
  error: number;
}

export class GazeModel {
  private samples: GazeSample[] = [];
  private fit: Fit | null = null;

  get ready(): boolean {
    return this.fit !== null;
  }

  get error(): number | null {
    return this.fit?.error ?? null;
  }

  get calibrationTargets(): number {
    return new Set(this.samples.filter(s => s.source === 'calibration').map(s => `${Math.round(s.target.x)},${Math.round(s.target.y)}`)).size;
  }

  /** Replace the calibration samples (keeps click samples) and refit. */
  setCalibration(samples: readonly { features: GazeFeatures; target: ScreenPoint }[]): boolean {
    this.samples = [
      ...this.samples.filter(s => s.source === 'click'),
      ...samples.map(s => ({ ...s, weight: 2, source: 'calibration' as const })),
    ];
    return this.refit();
  }

  /** The owner clicked the pet: they were looking at it. */
  addClick(features: GazeFeatures, target: ScreenPoint): void {
    this.samples.push({ features, target, weight: 1, source: 'click' });
    const clicks = this.samples.filter(s => s.source === 'click');
    if (clicks.length > maxClickSamples) this.samples.splice(this.samples.indexOf(clicks[0]!), 1);
    this.refit();
  }

  clear(): void {
    this.samples = [];
    this.fit = null;
  }

  predict(features: GazeFeatures): ScreenPoint | null {
    const fit = this.fit;
    if (!fit) return null;
    const row = this.row(features, fit);
    return { x: dot(fit.wx, row), y: dot(fit.wy, row) };
  }

  toJSON(): unknown {
    return { version: 1, samples: this.samples };
  }

  static fromJSON(data: unknown): GazeModel {
    const model = new GazeModel();
    const samples = (data as { version?: number; samples?: GazeSample[] } | null)?.samples;
    if (Array.isArray(samples)) {
      model.samples = samples.filter(s => s && s.features && s.target && featureKeys.every(k => Number.isFinite(s.features[k])));
      model.refit();
    }
    return model;
  }

  private row(features: GazeFeatures, fit: Pick<Fit, 'mean' | 'scale'>): number[] {
    return [1, ...featureKeys.map((key, i) => (features[key] - fit.mean[i]!) / fit.scale[i]!)];
  }

  private refit(): boolean {
    const targets = new Set(this.samples.map(s => `${Math.round(s.target.x / 50)},${Math.round(s.target.y / 50)}`)).size;
    if (this.samples.length < minSamples || targets < minTargets) {
      this.fit = null;
      return false;
    }
    const totalWeight = this.samples.reduce((sum, s) => sum + s.weight, 0);
    const mean = featureKeys.map(key => this.samples.reduce((sum, s) => sum + s.weight * s.features[key], 0) / totalWeight);
    const scale = featureKeys.map((key, i) => {
      const variance = this.samples.reduce((sum, s) => sum + s.weight * (s.features[key] - mean[i]!) ** 2, 0) / totalWeight;
      return Math.sqrt(variance) || 1;
    });
    const base = { mean, scale };
    const rows = this.samples.map(s => this.row(s.features, base));
    const n = featureKeys.length + 1;
    const ata = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    const atx = new Array<number>(n).fill(0);
    const aty = new Array<number>(n).fill(0);
    rows.forEach((row, r) => {
      const { weight, target } = this.samples[r]!;
      for (let i = 0; i < n; i++) {
        atx[i]! += weight * row[i]! * target.x;
        aty[i]! += weight * row[i]! * target.y;
        for (let j = 0; j < n; j++) ata[i]![j]! += weight * row[i]! * row[j]!;
      }
    });
    // Ridge on everything but the bias keeps few, noisy samples from overfitting.
    for (let i = 1; i < n; i++) ata[i]![i]! += ridge * totalWeight;
    const wx = solve(ata, atx);
    const wy = solve(ata, aty);
    if (!wx || !wy) {
      this.fit = null;
      return false;
    }
    const squared = rows.reduce((sum, row, r) => {
      const { target } = this.samples[r]!;
      return sum + (dot(wx, row) - target.x) ** 2 + (dot(wy, row) - target.y) ** 2;
    }, 0);
    this.fit = { mean, scale, wx, wy, error: Math.sqrt(squared / rows.length) };
    return true;
  }
}

function dot(a: readonly number[], b: readonly number[]): number {
  return a.reduce((sum, value, i) => sum + value * b[i]!, 0);
}

/** Is the predicted gaze on (or near) the pet? The margin grows with how inaccurate the model is. */
export function isLookingAt(point: ScreenPoint, rect: ScreenRect, modelError: number | null): boolean {
  const margin = Math.min(400, Math.max(120, 0.4 * Math.max(rect.width, rect.height), 0.8 * (modelError ?? 0)));
  return point.x >= rect.x - margin && point.x <= rect.x + rect.width + margin
    && point.y >= rect.y - margin && point.y <= rect.y + rect.height + margin;
}

/** Spots for calibration: corners and centre of the largest screen, a few on every other screen. */
export function calibrationTargets(monitors: readonly ScreenRect[]): ScreenPoint[] {
  if (!monitors.length) return [];
  const sorted = [...monitors].sort((a, b) => b.width * b.height - a.width * a.height);
  const spot = (m: ScreenRect, fx: number, fy: number) => ({ x: m.x + m.width * fx, y: m.y + m.height * fy });
  const targets: ScreenPoint[] = [];
  const [main, ...others] = sorted;
  targets.push(spot(main!, 0.5, 0.5), spot(main!, 0.15, 0.18), spot(main!, 0.85, 0.18), spot(main!, 0.15, 0.82), spot(main!, 0.85, 0.82));
  for (const m of others.slice(0, 2)) targets.push(spot(m, 0.5, 0.5), spot(m, 0.3, 0.2), spot(m, 0.7, 0.8));
  return targets;
}
