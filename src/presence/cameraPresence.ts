// Camera presence watcher: grabs low-resolution webcam frames, runs MediaPipe face landmarks
// (incl. eye-blink scores) and object detection on-device (WASM, CPU) about once a second and feeds the results to PresenceTracker.
// No frame ever leaves this process: nothing is drawn, saved or uploaded.

import type { FaceLandmarker, NormalizedLandmark, ObjectDetector } from '@mediapipe/tasks-vision';
import {
  PresenceTracker, trackedObjectLabels,
  type ActivitySighting, type Box, type FaceObservation, type ObjectObservation,
} from './presenceTracker';

import type { CameraStatus } from './status';

export type { CameraStatus };

export interface CameraPresenceCallbacks {
  onPresence(present: boolean): void;
  /** The owner dozed off at the desk (eyes closed for a while) or woke up again. */
  onOwnerAsleep?(asleep: boolean): void;
  onActivity(activity: ActivitySighting): void;
  onStatus(status: CameraStatus, detail?: string): void;
}

const presentIntervalMs = 1_000;
const awayIntervalMs = 1_500;
const retryAfterErrorMs = 15_000;
// Assets are served from our own origin (see vite.config.ts and public/models).
const wasmBase = new URL('mediapipe', new URL('.', document.baseURI)).href;
const modelBase = new URL('models/', new URL('.', document.baseURI)).href;

interface Detectors {
  face: FaceLandmarker;
  objects: ObjectDetector;
}

let detectorsPromise: Promise<Detectors> | null = null;

function loadDetectors(): Promise<Detectors> {
  detectorsPromise ??= (async () => {
    const vision = await import('@mediapipe/tasks-vision');
    const fileset = await vision.FilesetResolver.forVisionTasks(wasmBase);
    const [face, objects] = await Promise.all([
      vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${modelBase}face_landmarker.task`, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numFaces: 2,
        minFaceDetectionConfidence: 0.5,
        outputFaceBlendshapes: true,
      }),
      vision.ObjectDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${modelBase}efficientdet_lite0_int8.tflite`, delegate: 'CPU' },
        runningMode: 'VIDEO',
        scoreThreshold: 0.3,
        maxResults: 8,
        categoryAllowlist: [...trackedObjectLabels],
      }),
    ]);
    return { face, objects };
  })();
  detectorsPromise.catch(() => { detectorsPromise = null; });
  return detectorsPromise;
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

export class CameraPresence {
  private readonly tracker = new PresenceTracker();
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private timer: number | undefined;
  private running = false;
  private suspended = false;
  private generation = 0;
  private lastTimestamp = 0;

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
      const [stream, detectors] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15, max: 30 } },
        }),
        loadDetectors(),
      ]);
      if (generation !== this.generation) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.stream = stream;
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      video.setAttribute('aria-hidden', 'true');
      // WebKit only decodes frames for attached video elements; keep it invisible.
      video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;';
      video.srcObject = stream;
      document.body.append(video);
      this.video = video;
      await video.play();
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => this.fail(generation, 'The camera was disconnected or taken by another app.'));
      }
      this.tracker.reset(performance.now());
      this.callbacks.onStatus('watching');
      this.callbacks.onPresence(true);
      this.schedule(generation, presentIntervalMs, detectors);
    } catch (error) {
      if (generation !== this.generation) return;
      const name = error instanceof DOMException ? error.name : '';
      this.teardown();
      this.running = false;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        this.callbacks.onStatus('denied', 'Camera access was denied. Allow it in System Settings → Privacy & Security → Camera.');
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        this.callbacks.onStatus('error', 'No camera found.');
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

  /** Pause sampling (e.g. while the pet is hidden) without releasing the camera. */
  setSuspended(suspended: boolean): void {
    this.suspended = suspended;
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
      this.video.srcObject = null;
      this.video.remove();
      this.video = null;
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
    // MediaPipe VIDEO mode needs strictly increasing timestamps.
    const timestamp = Math.max(performance.now(), this.lastTimestamp + 1);
    this.lastTimestamp = timestamp;
    const width = video.videoWidth;
    const height = video.videoHeight;
    let faces: FaceObservation[] = [];
    let objects: ObjectObservation[] = [];
    try {
      const result = detectors.face.detectForVideo(video, timestamp);
      faces = result.faceLandmarks.flatMap((landmarks, index) => {
        const box = boxOfLandmarks(landmarks);
        if (!box) return [];
        // 13 / 14: inner upper / lower lip.
        const upper = landmarks[13];
        const lower = landmarks[14];
        const mouth = upper && lower ? { x: (upper.x + lower.x) / 2, y: (upper.y + lower.y) / 2 } : undefined;
        const shapes = result.faceBlendshapes[index]?.categories ?? [];
        const blink = (name: string) => shapes.find(shape => shape.categoryName === name)?.score;
        const left = blink('eyeBlinkLeft');
        const right = blink('eyeBlinkRight');
        const eyesClosed = left !== undefined && right !== undefined ? (left + right) / 2 : undefined;
        return [{ box, ...(mouth ? { mouth } : {}), ...(eyesClosed !== undefined ? { eyesClosed } : {}) }];
      });
      objects = detectors.objects.detectForVideo(video, timestamp).detections.flatMap((detection) => {
        const box = normalizedBox(detection.boundingBox, width, height);
        const category = detection.categories[0];
        return box && category ? [{ label: category.categoryName, score: category.score, box }] : [];
      });
    } catch (error) {
      console.error('camera presence sample failed', error);
    }
    const update = this.tracker.push({ at: performance.now(), faces, objects });
    if (update.changed) this.callbacks.onPresence(update.present);
    if (update.asleepChanged) this.callbacks.onOwnerAsleep?.(update.asleep);
    if (update.activity) this.callbacks.onActivity(update.activity);
    this.schedule(generation, update.present ? presentIntervalMs : awayIntervalMs, detectors);
  }
}
