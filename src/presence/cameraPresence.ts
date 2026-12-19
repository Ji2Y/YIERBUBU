// Camera presence watcher: grabs low-resolution webcam frames and, about once a second, runs
// MediaPipe on-device (WASM, CPU): face landmarks (eye blink / look-down scores, head pitch),
// hand landmarks and object detection. The results go to PresenceTracker.
// No frame ever leaves this process: nothing is drawn, saved or uploaded.

import type { FaceLandmarker, HandLandmarker, NormalizedLandmark, ObjectDetector } from '@mediapipe/tasks-vision';
import {
  PresenceTracker, trackedObjectLabels,
  type ActivitySighting, type Box, type FaceObservation, type HandObservation, type ObjectObservation,
  type PresenceUpdate,
} from './presenceTracker';
import { gazeFeatures, type GazeFeatures } from './gaze';

import type { CameraStatus } from './status';

export type { CameraStatus };

export interface CameraPresenceCallbacks {
  onPresence(present: boolean): void;
  /** The owner has closed their eyes for a few seconds (nobody watching the pet) or opened them. */
  onOwnerEyesShut?(shut: boolean): void;
  /** The owner dozed off at the desk (eyes closed for a while, no typing) or woke up again. */
  onOwnerAsleep?(asleep: boolean): void;
  /** The owner started or stopped smiling. */
  onOwnerSmiling?(smiling: boolean): void;
  /** The owner is looking at their phone instead of working, or stopped. */
  onOwnerOnPhone?(onPhone: boolean): void;
  onActivity(activity: ActivitySighting): void;
  onStatus(status: CameraStatus, detail?: string): void;
  /** Gaze features of the main face for every sample (null when no face is visible). */
  onGaze?(features: GazeFeatures | null): void;
  /** A short human-readable summary of what the last frame showed (for Settings). */
  onDiagnostics?(summary: string): void;
}

// Face every sample (eyes need a fine time resolution); hands and objects every other sample.
const presentIntervalMs = 500;
const awayIntervalMs = 1_500;
const retryAfterErrorMs = 15_000;
// Frames that stop changing (WebKit paused the hidden video, camera frozen) are not "nobody here".
const staleSamplesBeforeReplay = 3;
const staleSamplesBeforeError = 8;
const failedSamplesBeforeError = 5;
// Assets are served from our own origin (see vite.config.ts and public/models).
const wasmBase = new URL('mediapipe', new URL('.', document.baseURI)).href;
const modelBase = new URL('models/', new URL('.', document.baseURI)).href;

interface Detectors {
  face: FaceLandmarker;
  hands: HandLandmarker;
  objects: ObjectDetector;
}

let detectorsPromise: Promise<Detectors> | null = null;

function loadDetectors(): Promise<Detectors> {
  detectorsPromise ??= (async () => {
    const vision = await import('@mediapipe/tasks-vision');
    const fileset = await vision.FilesetResolver.forVisionTasks(wasmBase);
    const [face, hands, objects] = await Promise.all([
      vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${modelBase}face_landmarker.task`, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numFaces: 2,
        minFaceDetectionConfidence: 0.5,
        outputFaceBlendshapes: true,
      }),
      vision.HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${modelBase}hand_landmarker.task`, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.5,
      }),
      vision.ObjectDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${modelBase}efficientdet_lite0_int8.tflite`, delegate: 'CPU' },
        runningMode: 'VIDEO',
        scoreThreshold: 0.15,
        maxResults: 10,
        categoryAllowlist: [...trackedObjectLabels],
      }),
    ]);
    return { face, hands, objects };
  })();
  detectorsPromise.catch(() => { detectorsPromise = null; });
  return detectorsPromise;
}

// Cameras differ in what they can deliver; WebKit rejects the whole request ("Invalid constraint")
// when one setting cannot be met. Try what we would like first, then progressively less.
const cameraRequests: readonly MediaStreamConstraints[] = [
  { audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15 } } },
  { audio: false, video: { width: { ideal: 640 }, height: { ideal: 480 } } },
  { audio: false, video: true },
];

function errorName(error: unknown): string {
  // WebKit's OverconstrainedError is not a DOMException, so read the name off any error object.
  return typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : '';
}

async function openCamera(): Promise<MediaStream> {
  let lastError: unknown = null;
  for (const request of cameraRequests) {
    try {
      return await navigator.mediaDevices.getUserMedia(request);
    } catch (error) {
      lastError = error;
      const name = errorName(error);
      // Permission problems and a missing camera do not get better with looser settings.
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'NotFoundError') throw error;
    }
  }
  throw lastError;
}

function boxOfLandmarks(landmarks: readonly NormalizedLandmark[]): Box | null {
  if (!landmarks.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const { x, y } of landmarks) {
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function normalizedBox(box: { originX: number; originY: number; width: number; height: number } | undefined,
  width: number, height: number): Box | null {
  if (!box || width <= 0 || height <= 0) return null;
  return { x: box.originX / width, y: box.originY / height, w: box.width / width, h: box.height / height };
}

/** Face mesh indices: 1 nose tip, 10 forehead, 152 chin, 33 / 263 outer eye corners, 13 / 14 inner lips. */
function faceObservation(landmarks: readonly NormalizedLandmark[], shapes: readonly { categoryName: string; score: number }[]): FaceObservation | null {
  const box = boxOfLandmarks(landmarks);
  if (!box) return null;
  const at = (index: number) => landmarks[index];
  const upper = at(13);
  const lower = at(14);
  const mouth = upper && lower ? { x: (upper.x + lower.x) / 2, y: (upper.y + lower.y) / 2 } : undefined;
  const score = (name: string) => shapes.find(shape => shape.categoryName === name)?.score;
  const pair = (left: string, right: string) => {
    const a = score(left);
    const b = score(right);
    return a !== undefined && b !== undefined ? (a + b) / 2 : undefined;
  };
  const eyesClosed = pair('eyeBlinkLeft', 'eyeBlinkRight');
  const lookingDown = pair('eyeLookDownLeft', 'eyeLookDownRight');
  const smile = pair('mouthSmileLeft', 'mouthSmileRight');
  const nose = at(1);
  const top = at(10);
  const chin = at(152);
  const eyeA = at(33);
  const eyeB = at(263);
  const faceHeight = top && chin ? chin.y - top.y : 0;
  const noseDrop = nose && eyeA && eyeB && faceHeight > 0 ? (nose.y - (eyeA.y + eyeB.y) / 2) / faceHeight : undefined;
  return {
    box,
    ...(mouth ? { mouth } : {}),
    ...(eyesClosed !== undefined ? { eyesClosed } : {}),
    ...(lookingDown !== undefined ? { lookingDown } : {}),
    ...(smile !== undefined ? { smile } : {}),
    ...(noseDrop !== undefined ? { noseDrop } : {}),
  };
}

// Wrist, thumb tip, index/middle/ring/pinky knuckles and tips: enough to tell where a hand is.
const handPointIndices = [0, 4, 5, 8, 9, 12, 13, 16, 17, 20];

function summarize(faces: readonly FaceObservation[], hands: readonly HandObservation[],
  objects: readonly ObjectObservation[], update: PresenceUpdate): string {
  const face = faces[0];
  const parts = [
    face ? `face ✓ (eyes closed ${face.eyesClosed?.toFixed(2) ?? '?'}, looking down ${face.lookingDown?.toFixed(2) ?? '?'}, smile ${face.smile?.toFixed(2) ?? '?'})` : 'face ✗',
    `hands ${hands.length}`,
    objects.length ? objects.map(object => `${object.label} ${object.score.toFixed(2)}`).join(', ') : 'no objects',
    update.present ? 'present' : 'away',
  ];
  if (update.asleep) parts.push('asleep');
  else if (update.eyesShut) parts.push('eyes shut');
  if (update.onPhone) parts.push('on phone');
  if (update.smiling) parts.push('smiling');
  if (update.activity) parts.push(update.activity.kind);
  return parts.join(' · ');
}

export class CameraPresence {
  private readonly tracker = new PresenceTracker();
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private timer: number | undefined;
  private running = false;
  private suspended = false;
  private generation = 0;
  private lastTimestamp = 0;
  private lastVideoTime = -1;
  private staleSamples = 0;
  private failedSamples = 0;
  private sampleCount = 0;

  constructor(private readonly callbacks: CameraPresenceCallbacks) {}

  get isRunning(): boolean {
    return this.running;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    const generation = ++this.generation;
    this.callbacks.onStatus('starting');
    if (!navigator.mediaDevices?.getUserMedia) {
      this.running = false;
      this.callbacks.onStatus('unsupported', 'This window cannot use the camera (no mediaDevices).');
      return;
    }
    try {
      const [stream, detectors] = await Promise.all([openCamera(), loadDetectors()]);
      if (generation !== this.generation) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.stream = stream;
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('aria-hidden', 'true');
      // WebKit pauses muted videos it considers invisible (zero opacity, tiny, off-screen), which
      // freezes the frames. Keep it on screen, behind the pet, at an imperceptible opacity.
      video.style.cssText = 'position:fixed;left:0;bottom:0;width:64px;height:48px;opacity:0.01;'
        + 'pointer-events:none;z-index:-1;';
      video.srcObject = stream;
      // If WebKit pauses it anyway, start it again.
      video.addEventListener('pause', () => { if (this.video === video) void video.play().catch(() => {}); });
      document.body.append(video);
      this.video = video;
      await video.play();
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => this.fail(generation, 'The camera was disconnected or taken by another app.'));
      }
      this.tracker.reset(performance.now());
      this.lastVideoTime = -1;
      this.staleSamples = 0;
      this.failedSamples = 0;
      this.callbacks.onStatus('watching');
      this.callbacks.onPresence(true);
      this.schedule(generation, presentIntervalMs, detectors);
    } catch (error) {
      if (generation !== this.generation) return;
      const name = errorName(error);
      this.teardown();
      this.running = false;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        this.callbacks.onStatus('denied', 'Camera access was denied. Allow it in System Settings → Privacy & Security → Camera.');
      } else if (name === 'NotFoundError') {
        this.callbacks.onStatus('error', 'No camera found.');
      } else if (name === 'OverconstrainedError' || name === 'NotReadableError') {
        this.callbacks.onStatus('error', 'The camera could not be started. Close other apps using it and toggle this setting off and on.');
      } else {
        this.callbacks.onStatus('error', error instanceof Error ? error.message : String(error));
      }
    }
  }

  stop(): void {
    this.generation += 1;
    this.running = false;
    this.teardown();
    this.callbacks.onStatus('off');
  }

  /** The owner proved they are here (they clicked the pet): start counting absence afresh. */
  markPresent(): void {
    if (this.running) this.tracker.reset(performance.now());
  }

  /** The owner typed or used the mouse: they are here and awake, whatever the camera says. */
  noteInput(): void {
    if (!this.running) return;
    this.emit(this.tracker.noteInput(performance.now()));
  }

  /** How long closed eyes take to count as dozing off. */
  setAsleepAfter(ms: number): void {
    this.tracker.setAsleepAfter(ms);
  }

  /** How long closed or covered eyes take to count as "nobody watching". */
  setEyesShutAfter(ms: number): void {
    this.tracker.setEyesShutAfter(ms);
  }

  /** Pause sampling (e.g. while the pet is hidden) without releasing the camera. */
  setSuspended(suspended: boolean): void {
    this.suspended = suspended;
  }

  private emit(update: PresenceUpdate): void {
    if (update.changed) this.callbacks.onPresence(update.present);
    if (update.eyesShutChanged) this.callbacks.onOwnerEyesShut?.(update.eyesShut);
    if (update.smilingChanged) this.callbacks.onOwnerSmiling?.(update.smiling);
    if (update.asleepChanged) this.callbacks.onOwnerAsleep?.(update.asleep);
    if (update.onPhoneChanged) this.callbacks.onOwnerOnPhone?.(update.onPhone);
    if (update.activity) this.callbacks.onActivity(update.activity);
  }

  private fail(generation: number, detail: string): void {
    if (generation !== this.generation) return;
    this.teardown();
    this.callbacks.onStatus('error', detail);
    // Try again later: the camera may come back (another app released it, lid reopened…).
    this.timer = window.setTimeout(() => {
      if (generation !== this.generation) return;
      this.running = false;
      void this.start();
    }, retryAfterErrorMs);
  }

  private teardown(): void {
    window.clearTimeout(this.timer);
    this.timer = undefined;
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    if (this.video) {
      const video = this.video;
      this.video = null;
      video.srcObject = null;
      video.remove();
    }
  }

  private schedule(generation: number, delay: number, detectors: Detectors): void {
    this.timer = window.setTimeout(() => this.sample(generation, detectors), delay);
  }

  private sample(generation: number, detectors: Detectors): void {
    if (generation !== this.generation) return;
    const video = this.video;
    if (this.suspended || !video || video.readyState < 2 || !video.videoWidth) {
      this.schedule(generation, presentIntervalMs, detectors);
      return;
    }
    // A frozen frame says nothing about the owner: skip it rather than count it as "nobody here".
    if (video.currentTime === this.lastVideoTime) {
      this.staleSamples += 1;
      if (this.staleSamples === staleSamplesBeforeReplay) void video.play().catch(() => {});
      if (this.staleSamples === staleSamplesBeforeError) {
        this.callbacks.onStatus('error', 'The camera is on but no new frames arrive.');
      }
      this.schedule(generation, presentIntervalMs, detectors);
      return;
    }
    if (this.staleSamples >= staleSamplesBeforeError) this.callbacks.onStatus('watching');
    this.staleSamples = 0;
    this.lastVideoTime = video.currentTime;

    // MediaPipe VIDEO mode needs strictly increasing timestamps.
    const timestamp = Math.max(performance.now(), this.lastTimestamp + 1);
    this.lastTimestamp = timestamp;
    const width = video.videoWidth;
    const height = video.videoHeight;
    let faces: FaceObservation[];
    let gaze: GazeFeatures | null = null;
    let hands: HandObservation[] | null = null;
    let objects: ObjectObservation[] | null = null;
    const full = this.sampleCount++ % 2 === 0;
    try {
      const faceResult = detectors.face.detectForVideo(video, timestamp);
      faces = faceResult.faceLandmarks.flatMap((landmarks, index) => {
        const face = faceObservation(landmarks, faceResult.faceBlendshapes[index]?.categories ?? []);
        return face ? [face] : [];
      });
      // Gaze of the biggest (closest) face.
      let biggest = -1;
      faceResult.faceLandmarks.forEach((landmarks, index) => {
        const box = boxOfLandmarks(landmarks);
        const size = box ? box.w * box.h : 0;
        if (size > biggest) {
          biggest = size;
          gaze = gazeFeatures(landmarks);
        }
      });
      if (full) {
        hands = detectors.hands.detectForVideo(video, timestamp).landmarks.map(landmarks => ({
          points: handPointIndices.flatMap(index => (landmarks[index] ? [{ x: landmarks[index].x, y: landmarks[index].y }] : [])),
        }));
        objects = detectors.objects.detectForVideo(video, timestamp).detections.flatMap((detection) => {
          const box = normalizedBox(detection.boundingBox, width, height);
          const category = detection.categories[0];
          return box && category ? [{ label: category.categoryName, score: category.score, box }] : [];
        });
      }
    } catch (error) {
      // A failed frame is not an empty room: don't let errors make the owner "away".
      console.error('camera presence sample failed', error);
      this.failedSamples += 1;
      if (this.failedSamples === failedSamplesBeforeError) {
        this.callbacks.onStatus('error', `Detection keeps failing: ${error instanceof Error ? error.message : String(error)}`);
      }
      this.schedule(generation, presentIntervalMs, detectors);
      return;
    }
    if (this.failedSamples >= failedSamplesBeforeError) this.callbacks.onStatus('watching');
    this.failedSamples = 0;
    const update = this.tracker.push({ at: performance.now(), faces, objects, hands });
    this.emit(update);
    this.callbacks.onGaze?.(update.eyesShut || update.asleep ? null : gaze);
    if (hands && objects) this.callbacks.onDiagnostics?.(summarize(faces, hands, objects, update));
    this.schedule(generation, update.present ? presentIntervalMs : awayIntervalMs, detectors);
  }
}
