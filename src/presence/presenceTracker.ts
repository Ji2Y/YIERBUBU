// Pure presence/activity logic for the camera feature. It knows nothing about the camera or
// MediaPipe: it receives detections per sample and decides whether the owner is at the desk,
// whether they have dozed off, and whether they are eating or drinking. Kept separate so it can be tested without a camera.

/** A rectangle in normalized frame coordinates (0..1). */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FaceObservation {
  box: Box;
  /** Mouth centre, normalized. */
  mouth?: { x: number; y: number };
  /** How closed the eyes are, 0 (open) … 1 (closed): mean of the two eye-blink blendshapes. */
  eyesClosed?: number;
}

export interface ObjectObservation {
  label: string;
  score: number;
  box: Box;
}

export interface PresenceSample {
  at: number;
  faces: readonly FaceObservation[];
  /** `null` when the object detector was skipped for this sample. */
  objects: readonly ObjectObservation[] | null;
}

export type OwnerActivity = 'eating' | 'drinking';

export interface ActivitySighting {
  kind: OwnerActivity;
  /** COCO label that triggered it, e.g. "cup" or "sandwich". */
  label: string;
}

export interface PresenceUpdate {
  present: boolean;
  /** True when `present` flipped on this sample. */
  changed: boolean;
  /** The owner is at the desk with their eyes closed (dozed off). */
  asleep: boolean;
  /** True when `asleep` flipped on this sample. */
  asleepChanged: boolean;
  /** Confirmed eating/drinking on this sample, if any. */
  activity: ActivitySighting | null;
}

export interface PresenceTrackerOptions {
  /** How long without any sign of the owner before they count as away. */
  awayAfterMs?: number;
  /** Consecutive samples with the owner in view needed to count as back. */
  returnSamples?: number;
  /** How long the eyes must stay closed before the owner counts as asleep. */
  asleepAfterMs?: number;
}

const drinkLabels = new Set(['cup', 'bottle', 'wine glass']);
const eatLabels = new Set([
  'bowl', 'fork', 'spoon', 'banana', 'apple', 'sandwich', 'orange', 'broccoli', 'carrot',
  'hot dog', 'pizza', 'donut', 'cake',
]);

/** Labels the object detector needs to report for this tracker. */
export const trackedObjectLabels: readonly string[] = ['person', ...drinkLabels, ...eatLabels];

const personMinScore = 0.5;
const personMinArea = 0.05;
const objectMinScore = 0.3;
const mouthOverlapMin = 0.25;
const faceMemoryMs = 3_000;
const activityWindow = 3;
const activityConfirmations = 2;
const eyesClosedMin = 0.5;
const eyesOpenMax = 0.35;
const wakeSamples = 2;
// While asleep the face may slip out of view (head on the desk); keep "asleep" for this long.
const asleepFaceMemoryMs = 30_000;

function area(box: Box): number {
  return Math.max(0, box.w) * Math.max(0, box.h);
}

/** Fraction of `inner` that lies inside `outer`. */
export function overlapRatio(inner: Box, outer: Box): number {
  const x0 = Math.max(inner.x, outer.x);
  const y0 = Math.max(inner.y, outer.y);
  const x1 = Math.min(inner.x + inner.w, outer.x + outer.w);
  const y1 = Math.min(inner.y + inner.h, outer.y + outer.h);
  const innerArea = area(inner);
  if (innerArea <= 0 || x1 <= x0 || y1 <= y0) return 0;
  return ((x1 - x0) * (y1 - y0)) / innerArea;
}

/** The area around the mouth where a cup or food has to be to count as eating/drinking. */
export function mouthRegion(face: FaceObservation): Box {
  const { box } = face;
  const mouth = face.mouth ?? { x: box.x + box.w / 2, y: box.y + box.h * 0.75 };
  return { x: mouth.x - box.w * 0.9, y: mouth.y - box.h * 0.5, w: box.w * 1.8, h: box.h * 1.2 };
}

function activityForLabel(label: string): OwnerActivity | null {
  if (drinkLabels.has(label)) return 'drinking';
  if (eatLabels.has(label)) return 'eating';
  return null;
}

export class PresenceTracker {
  present = true;
  private readonly awayAfterMs: number;
  private readonly returnSamples: number;
  private lastSeenAt: number | null = null;
  private seenStreak = 0;
  private lastFace: { face: FaceObservation; at: number } | null = null;
  private recentActivity: (ActivitySighting | null)[] = [];
  asleep = false;
  private readonly asleepAfterMs: number;
  private eyesClosedSince: number | null = null;
  private eyesOpenStreak = 0;
  private lastClosedFaceAt: number | null = null;

  constructor(options: PresenceTrackerOptions = {}) {
    this.awayAfterMs = options.awayAfterMs ?? 12_000;
    this.returnSamples = options.returnSamples ?? 2;
    this.asleepAfterMs = options.asleepAfterMs ?? 8_000;
  }

  /** Forget history, e.g. after the camera restarts. The owner is assumed present. */
  reset(at: number): void {
    this.present = true;
    this.lastSeenAt = at;
    this.seenStreak = 0;
    this.lastFace = null;
    this.recentActivity = [];
    this.asleep = false;
    this.eyesClosedSince = null;
    this.eyesOpenStreak = 0;
    this.lastClosedFaceAt = null;
  }

  push(sample: PresenceSample): PresenceUpdate {
    if (this.lastSeenAt === null) this.lastSeenAt = sample.at;
    const face = sample.faces.reduce<FaceObservation | null>(
      (best, next) => (!best || area(next.box) > area(best.box) ? next : best), null);
    if (face) this.lastFace = { face, at: sample.at };

    const person = sample.objects?.find(object => object.label === 'person'
      && object.score >= personMinScore && area(object.box) >= personMinArea) ?? null;
    const seen = Boolean(face || person);

    const before = this.present;
    if (seen) {
      this.lastSeenAt = sample.at;
      this.seenStreak += 1;
      if (!this.present && this.seenStreak >= this.returnSamples) this.present = true;
    } else {
      this.seenStreak = 0;
      if (this.present && sample.at - this.lastSeenAt >= this.awayAfterMs) this.present = false;
    }

    let activity: ActivitySighting | null = null;
    if (sample.objects) {
      const sighting = this.present ? this.findActivity(sample, person?.box ?? null) : null;
      this.recentActivity.push(sighting);
      if (this.recentActivity.length > activityWindow) this.recentActivity.shift();
      if (sighting) {
        const matches = this.recentActivity.filter(entry => entry?.kind === sighting.kind).length;
        if (matches >= activityConfirmations) activity = sighting;
      }
    }
    if (!this.present) this.recentActivity = [];

    const wasAsleep = this.asleep;
    this.updateSleep(sample.at, face, seen);
    // Someone asleep at the desk is not eating or drinking.
    if (this.asleep) activity = null;

    return {
      present: this.present, changed: before !== this.present,
      asleep: this.asleep, asleepChanged: wasAsleep !== this.asleep,
      activity,
    };
  }

  private updateSleep(at: number, face: FaceObservation | null, seen: boolean): void {
    if (!this.present) {
      this.asleep = false;
      this.eyesClosedSince = null;
      this.eyesOpenStreak = 0;
      return;
    }
    const closed = face?.eyesClosed;
    if (closed !== undefined && closed >= eyesClosedMin) {
      this.eyesClosedSince ??= at;
      this.lastClosedFaceAt = at;
      this.eyesOpenStreak = 0;
      if (!this.asleep && at - this.eyesClosedSince >= this.asleepAfterMs) this.asleep = true;
      return;
    }
    if (closed !== undefined && closed <= eyesOpenMax) {
      this.eyesClosedSince = null;
      this.eyesOpenStreak += 1;
      if (this.asleep && this.eyesOpenStreak >= wakeSamples) this.asleep = false;
      return;
    }
    // No face, or eyes half closed: keep the current state, but a long-lost face ends "asleep"
    // only once nobody is seen at all (handled by `present`) or the face returns with open eyes.
    if (!face && this.eyesClosedSince !== null && seen
      && this.lastClosedFaceAt !== null && at - this.lastClosedFaceAt > asleepFaceMemoryMs && !this.asleep) {
      this.eyesClosedSince = null;
    }
  }

  private findActivity(sample: PresenceSample, personBox: Box | null): ActivitySighting | null {
    const recentFace = this.lastFace && sample.at - this.lastFace.at <= faceMemoryMs ? this.lastFace.face : null;
    // Without a face (it is often hidden behind a cup) fall back to the head area of the person box.
    const region = recentFace ? mouthRegion(recentFace)
      : personBox ? { x: personBox.x, y: personBox.y, w: personBox.w, h: personBox.h * 0.4 } : null;
    if (!region || !sample.objects) return null;
    let best: ObjectObservation | null = null;
    for (const object of sample.objects) {
      if (object.score < objectMinScore || !activityForLabel(object.label)) continue;
      if (overlapRatio(object.box, region) < mouthOverlapMin) continue;
      if (!best || object.score > best.score) best = object;
    }
    const kind = best ? activityForLabel(best.label) : null;
    return best && kind ? { kind, label: best.label } : null;
  }
}
