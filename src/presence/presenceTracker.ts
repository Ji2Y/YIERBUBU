// Pure presence/activity logic for the camera feature. It knows nothing about the camera or
// MediaPipe: it receives detections per sample (plus "the owner just typed / moved the mouse")
// and decides what the owner is up to, so the pet can copy it:
//   present / away, eyes shut (not watching), dozed off, on their phone, eating, drinking.
// Kept separate so it can be tested without a camera.
//
// Ground rule: keyboard & mouse input is proof the owner is here and awake. The camera can be
// wrong (bad light, looking down at the keys reads as "eyes closed"), input cannot.

/** A rectangle in normalized frame coordinates (0..1). */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface FaceObservation {
  box: Box;
  /** Mouth centre, normalized. */
  mouth?: Point;
  /** How closed the eyes are, 0 (open) … 1 (closed): mean of the two eye-blink blendshapes. */
  eyesClosed?: number;
  /** How far the eyes look down, 0 … 1: mean of the two eye-look-down blendshapes. */
  lookingDown?: number;
  /** How much the owner smiles, 0 … 1: mean of the two mouth-smile blendshapes. */
  smile?: number;
  /**
   * Head pitch proxy: (nose tip y − eye line y) / face height. It drops when the head tilts
   * back (as when drinking from a glass or bottle).
   */
  noseDrop?: number;
}

export interface HandObservation {
  /** A few landmarks per hand (wrist, knuckles, fingertips), normalized. */
  points: readonly Point[];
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
  /** `null`/absent when hand tracking was skipped for this sample. */
  hands?: readonly HandObservation[] | null;
}

export type OwnerActivity = 'eating' | 'drinking';

export interface ActivitySighting {
  kind: OwnerActivity;
  /** What gave it away: a COCO label ("cup", "sandwich"…), or "drink" / "food" from hand & head motion. */
  label: string;
}

export interface PresenceUpdate {
  present: boolean;
  /** True when `present` flipped on this update. */
  changed: boolean;
  /** The owner has had their eyes closed for a few seconds without typing: nobody is watching the pet. */
  eyesShut: boolean;
  eyesShutChanged: boolean;
  /** The owner is at the desk with their eyes closed for a while, and not typing (dozed off). */
  asleep: boolean;
  asleepChanged: boolean;
  /** The owner is smiling (held for a moment, not while eating or drinking). */
  smiling: boolean;
  smilingChanged: boolean;
  /** The owner is looking at their phone and not typing. */
  onPhone: boolean;
  onPhoneChanged: boolean;
  /** Confirmed eating/drinking on this sample, if any. */
  activity: ActivitySighting | null;
}

export interface PresenceTrackerOptions {
  /** How long without any sign of the owner (camera or input) before they count as away. */
  awayAfterMs?: number;
  /** Consecutive samples with the owner in view needed to count as back. */
  returnSamples?: number;
  /** How long the eyes must stay closed (without any input) before the owner counts as asleep. */
  asleepAfterMs?: number;
  /** How long the eyes must stay closed (without any input) before nobody counts as watching. */
  eyesShutAfterMs?: number;
}

const drinkLabels = new Set(['cup', 'bottle', 'wine glass']);
const eatLabels = new Set([
  'bowl', 'fork', 'spoon', 'banana', 'apple', 'sandwich', 'orange', 'broccoli', 'carrot',
  'hot dog', 'pizza', 'donut', 'cake',
]);
const phoneLabel = 'cell phone';

/** Labels the object detector needs to report for this tracker. */
export const trackedObjectLabels: readonly string[] = ['person', phoneLabel, ...drinkLabels, ...eatLabels];

const personMinScore = 0.5;
const personMinArea = 0.05;
const objectMinScore = 0.3;
// A glass of water is hard to recognise: accept weak detections when a hand is at the mouth.
const heldObjectMinScore = 0.15;
const mouthOverlapMin = 0.25;
const faceMemoryMs = 3_000;
const activityWindow = 3;
const activityConfirmations = 2;
// Repeated hand-to-mouth movements without a recognisable drink count as eating (chips, fruit…).
const biteWindowMs = 20_000;
const bitesForEating = 2;
// Head tilted back by this much (noseDrop below the owner's usual value) while the hand is at the mouth = drinking.
const drinkTiltMin = 0.04;

// Eye-blink scores vary per face and camera angle (a webcam above eye level reads open eyes as
// ~0.35). Thresholds sit above the owner's usual open-eye score, learnt while their eyes are open.
const eyesClosedMinFloor = 0.5;
const eyesOpenMaxFloor = 0.4;
const eyesClosedMargin = 0.22;
const eyesOpenMargin = 0.1;
const eyesBaselineStart = 0.2;
const eyesShutQuietMs = 3_000;
// A hand over the eyes counts as closed eyes (for "nobody watching", not for dozing off).
// Hands are only tracked every other sample, so a sighting holds for a moment.
const eyesCoveredHoldMs = 1_200;
// While something is at the mouth (and shortly after) the eyes are unreliable: drinking tilts the head
// back and the cup hides the face, which reads as "eyes closed". Don't judge the eyes then.
const mouthBusyGraceMs = 8_000;
// …and no dozing off right after eating or drinking.
const snackGraceMs = 20_000;
// After a recognised drink, more sips (hand to mouth without a recognisable cup) are the same drink.
const drinkMemoryMs = 20_000;
// One sip / bite = one event (the pet plays one full loop). A new one needs the mouth clear for this
// many object/hand samples in between (~3 s).
const snackClearSamples = 3;
// Smiles: on above smileOn for smileSamples in a row, off below smileOff for smileSamples in a row.
const smileOn = 0.5;
const smileOff = 0.3;
const smileSamples = 2;
const wakeSamples = 2;
// Looking down at the keys reads as "eyes closed": only count sleep with no input for this long.
const asleepQuietMs = 60_000;
// Eyes looking down (reading, phone, keyboard) read as half-closed lids: not "closed".
const lookingDownNotClosed = 0.5;

const phoneScoreMin = 0.35;
const lookingDownMin = 0.55;
const phoneWindow = 4;
const phoneConfirmations = 3;
// Glancing at a phone between keystrokes is not procrastinating.
const phoneQuietMs = 5_000;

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

function contains(box: Box, point: Point): boolean {
  return point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
}

function boxOfPoints(points: readonly Point[]): Box | null {
  if (!points.length) return null;
  const xs = points.map(point => point.x);
  const ys = points.map(point => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** The area around the mouth where a cup or food has to be to count as eating/drinking. */
export function mouthRegion(face: FaceObservation): Box {
  const { box } = face;
  const mouth = face.mouth ?? { x: box.x + box.w / 2, y: box.y + box.h * 0.75 };
  // Tight below the mouth: a cup held at chin or chest height between sips is not "at the mouth".
  return { x: mouth.x - box.w * 0.7, y: mouth.y - box.h * 0.5, w: box.w * 1.4, h: box.h * 0.85 };
}

/** Tighter area: a hand (or what it holds) right at the lips. Below the chin (chin resting on a hand) is outside. */
function lipsRegion(face: FaceObservation): Box {
  const { box } = face;
  const mouth = face.mouth ?? { x: box.x + box.w / 2, y: box.y + box.h * 0.75 };
  return { x: mouth.x - box.w * 0.45, y: mouth.y - box.h * 0.3, w: box.w * 0.9, h: box.h * 0.45 };
}

function activityForLabel(label: string): OwnerActivity | null {
  if (drinkLabels.has(label)) return 'drinking';
  if (eatLabels.has(label)) return 'eating';
  return null;
}

export class PresenceTracker {
  present = true;
  asleep = false;
  onPhone = false;
  private readonly awayAfterMs: number;
  private readonly returnSamples: number;
  private asleepAfterMs: number;
  private eyesShutAfterMs: number;
  eyesShut = false;
  private eyesBaseline = eyesBaselineStart;
  private eyesCoveredAt = -Infinity;
  private mouthBusyAt = -Infinity;
  private snackAt = -Infinity;
  private lastDrink: { label: string; at: number } | null = null;
  private snackOngoing: OwnerActivity | null = null;
  smiling = false;
  private smileStreak = 0;
  private snackClearCount = 0;
  private lastSeenAt: number | null = null;
  private lastInputAt = -Infinity;
  private seenStreak = 0;
  private lastFace: { face: FaceObservation; at: number } | null = null;
  private recentActivity: (ActivitySighting | null)[] = [];
  private eyesClosedSince: number | null = null;
  private eyesOpenStreak = 0;
  private recentPhone: boolean[] = [];
  private noseDropBaseline: number | null = null;
  private handWasAtMouth = false;
  private bites: number[] = [];

  constructor(options: PresenceTrackerOptions = {}) {
    this.awayAfterMs = options.awayAfterMs ?? 12_000;
    this.returnSamples = options.returnSamples ?? 2;
    this.asleepAfterMs = options.asleepAfterMs ?? 20_000;
    this.eyesShutAfterMs = options.eyesShutAfterMs ?? 3_000;
  }

  /** How long the eyes must stay closed (and no typing for a minute) before the owner counts as dozing off. */
  setAsleepAfter(ms: number): void {
    if (Number.isFinite(ms) && ms > 0) this.asleepAfterMs = ms;
  }

  setEyesShutAfter(ms: number): void {
    if (Number.isFinite(ms) && ms > 0) this.eyesShutAfterMs = ms;
  }

  /** Forget history, e.g. after the camera restarts. The owner is assumed present. */
  reset(at: number): void {
    this.present = true;
    this.asleep = false;
    this.eyesShut = false;
    this.onPhone = false;
    this.lastSeenAt = at;
    this.seenStreak = 0;
    this.lastFace = null;
    this.recentActivity = [];
    this.eyesClosedSince = null;
    this.eyesOpenStreak = 0;
    this.recentPhone = [];
    this.handWasAtMouth = false;
    this.bites = [];
    this.lastDrink = null;
    this.snackOngoing = null;
    this.snackClearCount = 0;
    this.smiling = false;
    this.smileStreak = 0;
    this.mouthBusyAt = -Infinity;
    this.snackAt = -Infinity;
    this.eyesCoveredAt = -Infinity;
  }

  /**
   * The owner typed or moved the mouse: they are here, awake and not on their phone, whatever
   * the camera thinks.
   */
  noteInput(at: number): PresenceUpdate {
    const before = this.snapshot();
    this.lastInputAt = at;
    this.lastSeenAt = at;
    this.present = true;
    this.asleep = false;
    this.eyesShut = false;
    this.onPhone = false;
    this.eyesClosedSince = null;
    this.recentPhone = [];
    return this.result(before, null);
  }

  push(sample: PresenceSample): PresenceUpdate {
    const before = this.snapshot();
    if (this.lastSeenAt === null) this.lastSeenAt = sample.at;
    const face = sample.faces.reduce<FaceObservation | null>(
      (best, next) => (!best || area(next.box) > area(best.box) ? next : best), null);
    if (face) this.lastFace = { face, at: sample.at };

    const person = sample.objects?.find(object => object.label === 'person'
      && object.score >= personMinScore && area(object.box) >= personMinArea) ?? null;
    const seen = Boolean(face || person);

    if (seen) {
      this.lastSeenAt = sample.at;
      this.seenStreak += 1;
      if (!this.present && this.seenStreak >= this.returnSamples) this.present = true;
    } else {
      this.seenStreak = 0;
      if (this.present && sample.at - this.lastSeenAt >= this.awayAfterMs) this.present = false;
    }

    const quietMs = sample.at - this.lastInputAt;
    if (this.handsOverEyes(sample, face)) this.eyesCoveredAt = sample.at;
    if (this.mouthBusy(sample, face, person?.box ?? null)) this.mouthBusyAt = sample.at;
    const covered = sample.at - this.eyesCoveredAt <= eyesCoveredHoldMs;
    const eyesUnreliable = sample.at - this.mouthBusyAt <= mouthBusyGraceMs;
    this.updateSleep(sample.at, face, quietMs, covered, eyesUnreliable, sample.at - this.snackAt <= snackGraceMs);
    this.updateSmile(face, eyesUnreliable);
    this.updatePhone(sample, face, quietMs);

    let activity: ActivitySighting | null = null;
    if (sample.objects || sample.hands) {
      const sighting = this.present && !this.asleep ? this.findActivity(sample, face, person?.box ?? null) : null;
      this.recentActivity.push(sighting);
      if (this.recentActivity.length > activityWindow) this.recentActivity.shift();
      let confirmed: ActivitySighting | null = null;
      if (sighting) {
        this.snackAt = sample.at;
        const matches = this.recentActivity.filter(entry => entry?.kind === sighting.kind).length;
        if (matches >= activityConfirmations) confirmed = sighting;
      }
      // Report each sip / bite once: when it starts, not on every frame it lasts.
      if (confirmed) {
        if (this.snackOngoing !== confirmed.kind) activity = confirmed;
        this.snackOngoing = confirmed.kind;
        this.snackClearCount = 0;
      } else if (this.snackOngoing && !sighting && ++this.snackClearCount >= snackClearSamples) {
        this.snackOngoing = null;
      }
    }
    if (!this.present) {
      this.recentActivity = [];
      this.bites = [];
      this.snackOngoing = null;
    }
    return this.result(before, activity);
  }

  private snapshot(): { present: boolean; eyesShut: boolean; asleep: boolean; onPhone: boolean; smiling: boolean } {
    return { present: this.present, eyesShut: this.eyesShut, asleep: this.asleep, onPhone: this.onPhone, smiling: this.smiling };
  }

  private result(before: ReturnType<PresenceTracker['snapshot']>, activity: ActivitySighting | null): PresenceUpdate {
    return {
      present: this.present, changed: before.present !== this.present,
      eyesShut: this.eyesShut, eyesShutChanged: before.eyesShut !== this.eyesShut,
      smiling: this.smiling, smilingChanged: before.smiling !== this.smiling,
      asleep: this.asleep, asleepChanged: before.asleep !== this.asleep,
      onPhone: this.onPhone, onPhoneChanged: before.onPhone !== this.onPhone,
      activity,
    };
  }

  /** A hand over the upper half of the (current or last seen) face. */
  private handsOverEyes(sample: PresenceSample, face: FaceObservation | null): boolean {
    if (!sample.hands?.length) return false;
    const known = face ?? (this.lastFace && sample.at - this.lastFace.at <= faceMemoryMs ? this.lastFace.face : null);
    if (!known) return false;
    const { box } = known;
    const eyes = { x: box.x - box.w * 0.1, y: box.y + box.h * 0.15, w: box.w * 1.2, h: box.h * 0.4 };
    return sample.hands.some(hand => hand.points.filter(point => contains(eyes, point)).length >= 2);
  }

  /** A hand at the lips, or a cup / food at the mouth (even weakly detected). */
  private mouthBusy(sample: PresenceSample, face: FaceObservation | null, personBox: Box | null): boolean {
    const known = face ?? (this.lastFace && sample.at - this.lastFace.at <= faceMemoryMs ? this.lastFace.face : null);
    const region = known ? mouthRegion(known)
      : personBox ? { x: personBox.x, y: personBox.y, w: personBox.w, h: personBox.h * 0.4 } : null;
    if (!region) return false;
    const lips = known ? lipsRegion(known) : region;
    if (sample.hands?.some(hand => hand.points.some(point => contains(lips, point)))) return true;
    return Boolean(sample.objects?.some(object => activityForLabel(object.label) !== null
      && object.score >= heldObjectMinScore && overlapRatio(object.box, region) >= mouthOverlapMin));
  }

  private updateSleep(at: number, face: FaceObservation | null, quietMs: number, covered = false,
    eyesUnreliable = false, justSnacked = false): void {
    if (!this.present) {
      this.asleep = false;
      this.eyesShut = false;
      this.eyesClosedSince = null;
      this.eyesOpenStreak = 0;
      return;
    }
    if (eyesUnreliable && !covered) {
      // Drinking / eating: eye readings mean nothing now. Start counting again afterwards.
      this.eyesClosedSince = null;
      return;
    }
    if (covered) {
      // Eyes hidden behind a hand: as good as closed for "nobody is watching".
      this.eyesClosedSince ??= at;
      this.eyesOpenStreak = 0;
      if (!this.eyesShut && at - this.eyesClosedSince >= this.eyesShutAfterMs && quietMs >= eyesShutQuietMs) this.eyesShut = true;
      return;
    }
    const closed = face?.eyesClosed;
    if (closed === undefined) {
      // No face (head down on the desk, or turned away): keep the current state, but closed eyes
      // only count while they are seen closed without interruption.
      this.eyesClosedSince = null;
      return;
    }
    const closedMin = Math.max(eyesClosedMinFloor, this.eyesBaseline + eyesClosedMargin);
    const openMax = Math.max(eyesOpenMaxFloor, this.eyesBaseline + eyesOpenMargin);
    if (closed >= closedMin && (face?.lookingDown ?? 0) < lookingDownNotClosed) {
      this.eyesClosedSince ??= at;
      this.eyesOpenStreak = 0;
      const shutFor = at - this.eyesClosedSince;
      if (!this.eyesShut && shutFor >= this.eyesShutAfterMs && quietMs >= eyesShutQuietMs) this.eyesShut = true;
      if (!this.asleep && !justSnacked && shutFor >= this.asleepAfterMs && quietMs >= asleepQuietMs) this.asleep = true;
    } else if (closed <= openMax) {
      // Learn what "open" looks like for this face and camera.
      this.eyesBaseline = this.eyesBaseline * 0.95 + closed * 0.05;
      this.eyesClosedSince = null;
      this.eyesOpenStreak += 1;
      if (this.eyesShut) this.eyesShut = false;
      if (this.asleep && this.eyesOpenStreak >= wakeSamples) this.asleep = false;
    } else {
      // Half-closed: keep the current state, but restart the closed-eyes count.
      this.eyesClosedSince = null;
    }
  }

  private updateSmile(face: FaceObservation | null, mouthBusy: boolean): void {
    const smile = face?.smile;
    if (!this.present || this.asleep || mouthBusy || smile === undefined) {
      // No face, or a busy mouth (chewing, sipping): no smile, and start counting again.
      this.smiling = false;
      this.smileStreak = 0;
      return;
    }
    const crossing = this.smiling ? smile <= smileOff : smile >= smileOn;
    this.smileStreak = crossing ? this.smileStreak + 1 : 0;
    if (this.smileStreak >= smileSamples) {
      this.smiling = !this.smiling;
      this.smileStreak = 0;
    }
  }

  private updatePhone(sample: PresenceSample, face: FaceObservation | null, quietMs: number): void {
    if (!this.present || this.asleep) {
      this.onPhone = false;
      this.recentPhone = [];
      return;
    }
    // Judge phone time only on samples where the object detector ran, so the window spans real time evenly.
    if (sample.objects === null) return;
    const phoneInView = sample.objects.some(object => object.label === phoneLabel && object.score >= phoneScoreMin);
    const evidence = Boolean(phoneInView || (face?.lookingDown ?? 0) >= lookingDownMin);
    this.recentPhone.push(evidence);
    if (this.recentPhone.length > phoneWindow) this.recentPhone.shift();
    const hits = this.recentPhone.filter(Boolean).length;
    if (!this.onPhone && hits >= phoneConfirmations && quietMs >= phoneQuietMs) this.onPhone = true;
    else if (this.onPhone && hits <= 1) this.onPhone = false;
  }

  private findActivity(sample: PresenceSample, face: FaceObservation | null, personBox: Box | null): ActivitySighting | null {
    const recentFace = face ?? (this.lastFace && sample.at - this.lastFace.at <= faceMemoryMs ? this.lastFace.face : null);
    // Without a face (it is often hidden behind a cup) fall back to the head area of the person box.
    const region = recentFace ? mouthRegion(recentFace)
      : personBox ? { x: personBox.x, y: personBox.y, w: personBox.w, h: personBox.h * 0.4 } : null;
    if (!region) return null;

    const lips = recentFace ? lipsRegion(recentFace) : region;
    const handsAtMouth = (sample.hands ?? []).filter(hand => hand.points.some(point => contains(lips, point)));
    const handAtMouth = handsAtMouth.length > 0;
    const handBoxes = handsAtMouth.map(hand => boxOfPoints(hand.points)).filter((box): box is Box => box !== null);

    // Track the owner's usual head pitch while nothing is at their mouth.
    const noseDrop = face?.noseDrop;
    if (noseDrop !== undefined && !handAtMouth) {
      this.noseDropBaseline = this.noseDropBaseline === null ? noseDrop : this.noseDropBaseline * 0.9 + noseDrop * 0.1;
    }
    // Count separate hand-to-mouth movements (bites).
    if (sample.hands) {
      if (handAtMouth && !this.handWasAtMouth) this.bites.push(sample.at);
      this.handWasAtMouth = handAtMouth;
      this.bites = this.bites.filter(at => sample.at - at <= biteWindowMs);
    }

    let best: ObjectObservation | null = null;
    for (const object of sample.objects ?? []) {
      if (!activityForLabel(object.label)) continue;
      const nearMouth = object.score >= objectMinScore && overlapRatio(object.box, region) >= mouthOverlapMin;
      const held = handAtMouth && object.score >= heldObjectMinScore
        && (overlapRatio(object.box, region) >= mouthOverlapMin || handBoxes.some(box => overlapRatio(object.box, box) > 0));
      if (!nearMouth && !held) continue;
      if (!best || object.score > best.score) best = object;
    }
    const kind = best ? activityForLabel(best.label) : null;
    if (best && kind) {
      if (kind === 'drinking') {
        this.lastDrink = { label: best.label, at: sample.at };
        this.bites = [];
      }
      return { kind, label: best.label };
    }

    if (!handAtMouth) return null;
    // More sips right after a recognised drink are still that drink, not eating.
    if (this.lastDrink && sample.at - this.lastDrink.at <= drinkMemoryMs) {
      this.lastDrink.at = sample.at;
      this.bites = [];
      return { kind: 'drinking', label: this.lastDrink.label };
    }
    // Hand at the mouth with the head tilted back: drinking something we could not recognise (a glass of water).
    if (noseDrop !== undefined && this.noseDropBaseline !== null && this.noseDropBaseline - noseDrop >= drinkTiltMin) {
      this.lastDrink = { label: 'drink', at: sample.at };
      this.bites = [];
      return { kind: 'drinking', label: 'drink' };
    }
    // Hand going to the mouth again and again: snacking. A hand resting there (chin on hand) is one movement only.
    if (this.bites.length >= bitesForEating) return { kind: 'eating', label: 'food' };
    return null;
  }
}
