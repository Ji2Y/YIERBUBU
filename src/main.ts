import './style.css';
import { idleInterval, MotionCadence } from './renderCadence';
import {
  defaultKeyboardLayout, isKeyboardLayout, isMainTypingKey, keyAtPoint, keyForCode, keyLabelText, keyPoint, keyPosition,
  typingShiftFor, type Hand, type KeyboardLayout, type KeyPlacement,
} from './keyboard';
import {
  addMouseClickEffect, drawMouseClickEffects, emptyMouseButtonDepths, mouseGripPoint, mouseHomeFor,
  type MouseButton, type MouseClickEffect, type MousePosition,
} from './mouse';
import {
  scene, typingHover,
  type Character, type HeadRubMotion, type PawMotion,
} from './bearScene';
import { isTimelineBehavior } from './characters/behavior';
import { ActionRegistry, type IdleActionBinding } from './characters/actions';
import { ActivationCoordinator } from './characters/activation';
import { createBuiltinPackRuntime } from './characters/builtin/runtime';
import { BUILTIN_PACK_ID, legacyCharacterToRef, refToLegacyCharacter } from './characters/builtin/catalog';
import { CharacterRuntimeHost, findHitRegionAt, hitTestRegionById } from './characters/runtime';
import type { ActionRegistration, CharacterRef, HitRegion, MemberFrame, PackRuntime } from './characters/types';
import { createVectorPackRuntime, type VectorPackRuntime } from './characters/vector/runtime';
import { fishingFrameMs } from './fishing';
import { fishingEnterMs, fishingHandoff } from './fishingChairMotion';
import { mix, smoothStep } from './drawUtils';
import {
  bobaDurationMs, deepSleepIdleMs, deskIdleEnterMs, deskIdleExitPoseAt, deskIdleFrameMs, deskIdlePoseAt, idleDelayMs,
  isLateNight, shortIdleCooldownMs, teaDurationMs, shortIdleMaxMs, shortIdleMinMs, shortIdleTriggerChance, type DeskIdlePose,
  type IdleKind,
} from './idleActions';
import { characterSwitchMs } from './characterSwitch';
import { stretchDurationMs } from './stretchMotion';
import { whistleDurationMs } from './whistle';
import { makeupDurationMs, makeupNextFrameIn } from './makeupMotion';
import { nosePickDurationMs, nosePickNextFrameIn } from './nosePick';
import { noodleDurationMs } from './noodle';
import { drumstickDurationMs } from './drumstick';
import { cheekRubDurationMs, cheekRubExitDuration } from './cheekRubMotion';
import type { CheekPinchMotion } from './cheekPinch';
import {
  addCanvasKeyProjection, clearCanvasKeyProjections, clearDomKeyProjections, drawCanvasKeyProjections,
  showKeyProjection, type CanvasKeyProjection,
} from './keyProjection';
import {
  defaultCameraTiming, normalizeCameraTiming, defaultRestReminder, tauri,
  type CharacterActivationRequest, type CharacterSelectionSnapshot, type PassThroughCursor,
  type CameraTiming, type PetPreferences, type PetSettings, type ValidatedPackPayload,
} from './desktopApi';
import {
  drawRestReminderButton, drawRestReminderTitle, positionRestReminderButton, restReminderButtonDelayMs,
  restReminderResponseMs, restReminderSceneOffset, restReminderTitleFrameMs,
} from './restReminder';
import { CameraPresence, type CameraStatus } from './presence/cameraPresence';
import type { ActivitySighting } from './presence/presenceTracker';
import { publishCameraStatus, type GazeStatus } from './presence/status';
import {
  GazeModel, calibrationTargets, isLookingAt,
  type GazeFeatures, type ScreenPoint, type ScreenRect,
} from './presence/gaze';
import { isLanguage, setLanguage, systemLanguage, t, translatePage } from './i18n';
import {
  BUILTIN_AIRPODS_MAX_ID, accessoryStorageKey, isAirPodsMaxColor, type AirPodsMaxColor, type SavedAccessoryState,
} from './accessories';
import { actionRequiresHeadphonesOff, HeadphoneController } from './headphoneState';

// Key progress runs from 0 to 1. When re-pressing, the paw only needs to lift above the contact point, not retract fully.
const contactProgress = 0.75;
const repeatLiftProgress = 0.46;
const repeatLiftSeconds = 0.065;
const keyReleaseSeconds = 0.14;
const keyPressSeconds = 0.098;
const chordPressSeconds = 0.085;
const mouseReachSeconds = 0.215;
const fullTravelDistance = 130;
// Approach rate of the hover height (per second) and how long the hover holds after typing stops, so the idle paw doesn't twitch up and down while the other hand types continuously.
const hoverRate = { raise: 14, release: 7 };
const hoverHoldMs = 320;
// The secondary key area (arrows / editing block / numpad) uses one fixed horizontal follow position, so the character doesn't shift left and right key by key during repeated presses in that area.
const sideZoneShift = 22;
const mouseIdleDelayMs = 350;
const activeMouseGraceMs = 120;
const typingIdleDelayMs = 450;
const keyReleaseForMouse = 0.38;
const headRubRadius = 78;
const windowDragThreshold = 4;
const vectorHoldMs = 400;
const rapidKeyGapMs = 300;
const sweatDelayMs = 3_000;
const sweatFadeMs = 240;
const fishingExitMs = 1_340;
const fishingCycleStartMs = fishingEnterMs * fishingHandoff;
const fishingEntryOffsetMs = 62;
const passThroughHoverOpacity = 50;
const passThroughHoverRecheckMs = 100;
function restReminderAnnouncement(): string {
  return t('Time for a break');
}

type PetAction =
  | { kind: 'key' | 'backgroundKey'; code: string; down: boolean }
  | { kind: 'mouse'; dx: number; dy: number }
  | { kind: 'mouseButton'; button: MouseButton; down: boolean }
  | { kind: 'activity' }
  | { kind: 'reset' };

const petWindow = tauri?.window.getCurrentWindow();
// While the owner is away (camera), a nap only ends when the pet is clicked.
const awayNapAfterMs = 3 * 60_000;
// Caught slacking: the bears sweat for this long.
const caughtSweatMs = 1_700;
// Eye tracking: staring at the pet this long counts as "looking at it"…
const stareMs = 3_000;
// "Look back and smile" when you stare at them while they work.
const greetMs = 1_800;
const greetCooldownMs = 20_000;
const gazeStorageKey = 'yierbubu.gaze.v1';
const calibrationSettleMs = 1_200;
const calibrationCollectMs = 1_600;

function loadGazeModel(): GazeModel {
  try {
    const raw = localStorage.getItem(gazeStorageKey);
    return raw ? GazeModel.fromJSON(JSON.parse(raw)) : new GazeModel();
  } catch {
    return new GazeModel();
  }
}

// Where the camera saw the owner snacking → which built-in action the pet plays along with.
function snackActionFor(activity: ActivitySighting): ShortIdleKind {
  // A mug is hot tea; a bottle, a glass or anything we could not recognise is bubble tea.
  if (activity.kind === 'drinking') return activity.label === 'cup' ? 'tea' : 'boba';
  return activity.label === 'bowl' || activity.label === 'fork' || activity.label === 'spoon' ? 'noodle' : 'drumstick';
}
if (petWindow) document.documentElement.classList.add('desktop-pet');

interface KeyMotion {
  key: KeyPlacement;
  holds: number;
  progress: number;
  completingTap: boolean;
  lifting: boolean;
}

interface MouseButtonMotion {
  held: boolean;
  progress: number;
  completingTap: boolean;
}

const mouseButtonOrder: readonly MouseButton[] = ['left', 'right', 'middle'];
const mouseButtonLabels: Record<MouseButton, string> = {
  left: 'left button',
  right: 'right button',
  middle: 'wheel button',
};

function mouseButtonFromDom(button: number): MouseButton | undefined {
  if (button === 0) return 'left';
  if (button === 1) return 'middle';
  if (button === 2) return 'right';
  return undefined;
}

interface HandTarget {
  id: KeyPlacement | 'mouse' | 'hover';
  pose: PawMotion;
}

interface HandMotion {
  target: HandTarget['id'] | null;
  pose: PawMotion | null;
  from: PawMotion | null;
  travel: number;
  keyDistance: number;
}

interface HeadRubGesture {
  pointerId: number;
  start: MousePosition;
  offset: MousePosition;
  sample?: { clientX: number; clientY: number; bounds: DOMRect; pending: boolean };
}

interface VectorGesture {
  pointerId: number;
  area: string;
  start: MousePosition;
  clientStart: MousePosition;
  active?: ActionRegistration;
  holdTimer?: number;
}

interface PendingKeyTap {
  pointerId: number;
  start: MousePosition;
  key: KeyPlacement;
}

interface FishingMotion {
  amount: number;
  elapsedMs: number;
}

type LongIdleKind = 'fishing' | 'phone';
type RestReminder =
  | { phase: 'vector'; startedAt: number; respondBy: number | null }
  | { phase: 'rubbing'; respondBy: number | null }
  | { phase: 'closing'; rubbingElapsedMs: number; stretch: boolean }
  | { phase: 'stretching' };

const shortIdleActions = {
  tea: { durationMs: teaDurationMs },
  boba: { durationMs: bobaDurationMs },
  noodle: { durationMs: noodleDurationMs },
  drumstick: { durationMs: drumstickDurationMs },
  cheekRub: { durationMs: cheekRubDurationMs },
  stretch: { durationMs: stretchDurationMs },
  whistle: { durationMs: whistleDurationMs },
  makeup: { durationMs: makeupDurationMs, nextFrameIn: makeupNextFrameIn },
  nosePick: {
    durationMs: nosePickDurationMs,
    nextFrameIn: (elapsedMs: number) => nosePickNextFrameIn(elapsedMs, deskIdleFrameMs),
  },
};
type ShortIdleKind = keyof typeof shortIdleActions;

function isShortIdle(kind: string): kind is ShortIdleKind {
  return Object.prototype.hasOwnProperty.call(shortIdleActions, kind);
}

function randomShortIdleDelay(): number {
  return shortIdleMinMs + Math.random() * (shortIdleMaxMs - shortIdleMinMs);
}

type IdleExit =
  | { kind: 'fishing'; at: number; elapsedMs: number }
  | { kind: 'desk'; at: number; from: DeskIdlePose; manual?: boolean };

const characterNames: Record<Character, string> = { 一二: 'Yier', 布布: 'Bubu' };

function characterName(character: Character): string {
  return t(characterNames[character]);
}

// English keys for t(); translated when shown.
const idleDescriptions: Record<IdleKind, string> = {
  fishing: '{name} is slacking off',
  phone: '{name} is sneaking a look at the phone',
  tea: '{name} is drinking hot tea',
  boba: '{name} is drinking bubble tea',
  noodle: '{name} is eating cup noodles',
  drumstick: '{name} is eating a drumstick',
  cheekRub: '{name} is rubbing cheeks',
  stretch: '{name} is stretching',
  whistle: '{name} is whistling',
  makeup: '{name} is touching up makeup',
  nosePick: '{name} is picking nose',
  sleep: '{name} is dozing off',
};

function idleDescription(character: Character, kind: IdleKind): string {
  return t(idleDescriptions[kind], { name: characterName(character) });
}

function petCanvasTitle(): string {
  return t('Hold the head to rub it, hold the left cheek to pinch it, drag the body or keyboard to move the pet, right-click to open the pet menu');
}

function idleEnterDuration(kind: IdleKind): number {
  return kind === 'fishing' ? fishingEnterMs : deskIdleEnterMs[kind];
}

const canvas = document.querySelector<HTMLCanvasElement>('#bear-scene');
const status = document.querySelector<HTMLParagraphElement>('#press-status');
const characters = document.querySelector<HTMLFieldSetElement>('#characters');
const context = canvas?.getContext('2d');

if (!canvas || !status || !context || !characters) {
  throw new Error(t('The Yier & Bubu scene requires Canvas 2D, a character selector and a key status indicator.'));
}

translatePage();
void startBearScene(canvas, context, status, characters);

function pressDepthAt(progress: number): number {
  return Math.max(0, (progress - contactProgress) / (1 - contactProgress));
}

function updateHand(hand: HandMotion, target: HandTarget | null, seconds: number): boolean {
  if (!target) {
    hand.target = null;
    hand.pose = null;
    hand.from = null;
    return false;
  }

  const next = target.pose;
  if (hand.target !== target.id) {
    const from = hand.pose;
    hand.keyDistance = hand.target !== 'mouse' && target.id !== 'mouse' && from
      ? Math.min(1, Math.hypot(next.aim.x - from.aim.x, next.aim.y - from.aim.y) / fullTravelDistance) : 0;
    hand.target = target.id;
    hand.from = hand.pose;
    hand.travel = 0;
  }

  // Finish the lateral shift before the key lands (even fast repeated typing arrives before touching the keycap), leaving time for the arm to bend when switching to the mouse.
  const travelSeconds = target.id === 'mouse' ? mouseReachSeconds
    : 0.028 + 0.016 * hand.keyDistance;
  hand.travel = Math.min(1, hand.travel + seconds / travelSeconds);
  if (hand.from && hand.travel < 1) {
    const t = smoothStep(hand.travel);
    const from = hand.from;
    const arc = Math.sin(Math.PI * t);
    const betweenKeys = !from.mouseGrip && target.id !== 'mouse';
    hand.pose = {
      aim: {
        x: mix(from.aim.x, next.aim.x, t),
        y: mix(from.aim.y, next.aim.y, t) - (betweenKeys ? 3 + 5 * hand.keyDistance : 0) * arc,
      },
      swing: Math.max(0, mix(from.swing, next.swing, t) - (betweenKeys ? 0 : 0.26 * arc)),
      pressDepth: mix(from.pressDepth, next.pressDepth, t),
      mouseGrip: mix(from.mouseGrip ?? 0, next.mouseGrip ?? 0, t),
    };
    return true;
  }

  hand.pose = next;
  hand.from = null;
  return false;
}

function approach(value: number, target: number, blend: number, tolerance: number): number {
  const next = value + (target - value) * blend;
  return Math.abs(next - target) < tolerance ? target : next;
}

async function startBearScene(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  status: HTMLParagraphElement,
  characters: HTMLFieldSetElement,
): Promise<void> {
  const header = characters.closest('header')!;
  const stage = canvas.closest<HTMLDivElement>('.scene-stage')!;
  const projectionControl = document.querySelector<HTMLInputElement>('#pet-key-projection')!;
  const layoutControl = document.querySelector<HTMLSelectElement>('#pet-keyboard-layout');
  const projectionLayer = document.querySelector<HTMLDivElement>('#key-projections')!;
  // The native button owns input and focus. The canvas also paints it for X11's native presentation.
  const restButton = document.querySelector<HTMLButtonElement>('#rest-reminder-acknowledge')!;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  positionRestReminderButton(restButton);
  const canvasProjections: CanvasKeyProjection[] = [];
  let inputEnabled = true;
  let lowPowerMode = false;
  // `?camera` in the browser preview turns the camera feature on; `?camera=sim` (dev) fakes it.
  const cameraParam = new URLSearchParams(location.search).get('camera');
  let cameraPresenceWanted = cameraParam !== null && cameraParam !== 'sim';
  let cameraTiming: CameraTiming = { ...defaultCameraTiming };
  const cadence = new MotionCadence();
  let adaptive = false;
  const displayContext = ctx;
  let frameBuffer: HTMLCanvasElement | undefined;
  let baseOpacity = 100;
  let sceneOpacity = 100;
  let passThroughCursor: PassThroughCursor | null = null;
  let passThroughHovered = false;
  let lastHoverCheckAt = -Infinity;
  let exitStartedAt: number | null = null;
  let pendingExit = false;
  const headphones = new HeadphoneController();
  let startupHeadphones = false;
  let startupHeadphoneColor: AirPodsMaxColor | null = null;
  let accessoryStates: Record<string, SavedAccessoryState> = {};
  let nativeFrameEnabled = true;
  let nativeFrameVisible = false;
  let nativeFrameTimer: number | undefined;
  let nativeFramePending = false;
  let nativeFrameDirty = false;
  let projectionEnabled = projectionControl.checked;
  let restPreferences = defaultRestReminder;
  const depths = new Map<KeyPlacement, number>();
  const initialLayout: KeyboardLayout = layoutControl && isKeyboardLayout(layoutControl.value)
    ? layoutControl.value : defaultKeyboardLayout;
  const mouse = { ...mouseHomeFor(initialLayout) };
  const workstation = {
    pressDepths: depths,
    mouse,
    mouseButtons: { ...emptyMouseButtonDepths },
    devicesFacePet: false,
    keyboardLayout: initialLayout,
  };
  let character = syncCharacter();
  const runtimeHost = new CharacterRuntimeHost(createBuiltinPackRuntime(), legacyCharacterToRef(character).memberId);
  const actionRegistry = new ActionRegistry(runtimeHost.runtime, runtimeHost.memberId);
  let activeVectorRuntime: VectorPackRuntime | null = null;
  let vectorPointerGesture: VectorGesture | null = null;
  let exitConfirmed = false;
  let exitDuration = 0;
  let vectorHandoff: { from: string; startedAt: number; duration: number } | null = null;
  let vectorIdle: IdleActionBinding | undefined;
  let startupSelection: CharacterRef | null = null;
  let startupSelectionVersion = 0;

  function isVectorRuntime(runtime: PackRuntime): runtime is VectorPackRuntime {
    return 'controller' in runtime;
  }

  function trialDrawRuntime(runtime: PackRuntime, memberId: string): void {
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 60;
    probeCanvas.height = 50;
    const probeCtx = probeCanvas.getContext('2d');
    if (!probeCtx) {
      probeCanvas.width = 0;
      throw new Error(t('Unable to create the character pack test-render canvas'));
    }
    try {
      probeCtx.setTransform(probeCanvas.width / scene.width, 0, 0, probeCanvas.height / scene.height, 0, 0);
      runtime.drawMember(probeCtx, {
        memberId,
        nowMs: performance.now(),
        facing: 'left',
        workstation: {
          mouse: mouseHomeFor(workstation.keyboardLayout),
          mouseButtons: { ...emptyMouseButtonDepths },
          keyboardLayout: workstation.keyboardLayout,
          devicesFacePet: workstation.devicesFacePet,
          pressDepths: new Map(),
        },
        leftPaw: null,
        rightPaw: null,
        headRub: { x: 0, y: 0, amount: 0 },
        sweat: null,
        cleanFrame: true,
      });
    } finally {
      probeCanvas.width = 0;
    }
  }

  function syncActiveMember(memberId: string): void {
    runtimeHost.selectMember(memberId);
    actionRegistry.bind(runtimeHost.runtime, runtimeHost.memberId);
    activeVectorRuntime?.controller.reset();
  }

  function applySceneOpacity(): void {
    const percentage = passThroughHovered && exitStartedAt === null
      ? Math.min(baseOpacity, passThroughHoverOpacity)
      : baseOpacity;
    if (sceneOpacity !== percentage) {
      sceneOpacity = percentage;
      queueNativeFrame();
    }
    const opacity = String(percentage / 100);
    if (stage.style.opacity !== opacity) stage.style.opacity = opacity;
  }

  function setBaseOpacity(percentage: number): void {
    baseOpacity = percentage;
    applySceneOpacity();
  }

  function startPetDragging(): void {
    if (!tauri) return;
    void tauri.core.invoke('start_pet_dragging').catch((error: unknown) => {
      console.error('Failed to drag the pet window', error);
    });
  }

  function isCursorOnCharacter(cursor: PassThroughCursor): boolean {
    if (canvas.width <= 0 || canvas.height <= 0) return false;
    const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(cursor.x * canvas.width)));
    const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(cursor.y * canvas.height)));
    return ctx.getImageData(x, y, 1, 1).data[3] > 0;
  }

  function syncPassThroughHover(force = false): void {
    if (!passThroughCursor || exitStartedAt !== null) {
      lastHoverCheckAt = -Infinity;
      if (!passThroughHovered) return;
      passThroughHovered = false;
      applySceneOpacity();
      return;
    }
    const now = performance.now();
    if (!force && now - lastHoverCheckAt < passThroughHoverRecheckMs) return;
    lastHoverCheckAt = now;
    const hovered = isCursorOnCharacter(passThroughCursor);
    if (passThroughHovered === hovered) return;
    passThroughHovered = hovered;
    applySceneOpacity();
  }

  if (tauri) {
    const { core } = tauri;
    try {
      // Subscribe before fetching the initial state so a change during startup isn't lost.
      let powerEvent = false;
      await petWindow?.listen<boolean>('pet-low-power', ({ payload }) => {
        powerEvent = true;
        lowPowerMode = payload;
        cadence.reset();
      }).catch(console.error);
      const settings = await core.invoke<PetSettings>('get_pet_settings');
      // First, so the cached language the other windows start from stays in sync.
      if (isLanguage(settings.preferences.language)) {
        if (setLanguage(settings.preferences.language)) translatePage();
      } else {
        // First run (or settings from an older version): follow the system language and remember it,
        // so the tray, Dock and other windows use it too.
        const detected = systemLanguage();
        if (setLanguage(detected)) translatePage();
        void core.invoke('set_pet_preference', { change: { kind: 'language', value: detected } }).catch(console.error);
      }
      adaptive = settings.lowPowerMode !== undefined;
      if (!powerEvent) lowPowerMode = settings.lowPowerMode ?? false;
      inputEnabled = settings.inputEnabled;
      if (settings.linuxInput !== undefined && settings.linuxInput !== 'wayland') {
        const buffer = document.createElement('canvas');
        const drawingContext = buffer.getContext('2d');
        if (drawingContext) {
          frameBuffer = buffer;
          ctx = drawingContext;
          displayContext.globalCompositeOperation = 'copy';
        }
      }
      character = settings.preferences.character;
      syncActiveMember(legacyCharacterToRef(character).memberId);
      if (settings.characterSelection) {
        startupSelection = settings.characterSelection;
        startupSelectionVersion = settings.selectionVersion ?? 1;
      }
      projectionEnabled = settings.preferences.keyProjection;
      cameraPresenceWanted = settings.preferences.cameraPresence === true;
      cameraTiming = normalizeCameraTiming(settings.preferences.cameraTiming);
      accessoryStates = { ...(settings.preferences.accessories ?? {}) };
      const savedHp = accessoryStates[accessoryStorageKey('builtin', '', BUILTIN_AIRPODS_MAX_ID)];
      startupHeadphones = savedHp ? Boolean(savedHp.enabled) : Boolean(settings.preferences.headphones);
      startupHeadphoneColor = savedHp && isAirPodsMaxColor(savedHp.variant) ? savedHp.variant : null;
      restPreferences = settings.preferences.restReminder ?? defaultRestReminder;
      workstation.devicesFacePet = settings.preferences.devicesFacePet;
      passThroughCursor = settings.passThroughCursor ?? null;
      if (isKeyboardLayout(settings.preferences.keyboardLayout)) {
        workstation.keyboardLayout = settings.preferences.keyboardLayout;
        Object.assign(mouse, mouseHomeFor(workstation.keyboardLayout));
      }
      setBaseOpacity(settings.preferences.opacity);
    } catch (error) {
      console.error('Failed to read pet settings', error);
    }
    canvas.tabIndex = 0;
    canvas.title = petCanvasTitle();
    canvas.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      resetMouseButtons();
      clearMouseClickEffects(80);
      void core.invoke('open_pet_menu', {
        x: event.clientX,
        y: event.clientY,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      }).catch((error: unknown) => {
        console.error('Failed to open the pet menu', error);
        status.textContent = t('Failed to open the pet menu');
      });
    });
  } else {
    projectionControl.addEventListener('change', () => setProjectionEnabled(projectionControl.checked));
    layoutControl?.addEventListener('change', () => {
      if (isKeyboardLayout(layoutControl.value)) setKeyboardLayout(layoutControl.value);
    });
    characters.addEventListener('change', () => selectCharacter(syncCharacter()));
  }

  let selectedCharacter = character;
  let characterSwitch: { to: Character; startedAt: number } | null = null;
  let gazeKey: KeyPlacement | undefined;
  let windowVisible = true;
  let nativeReveal = false;
  function isHidden(): boolean {
    return !windowVisible || (document.hidden && !nativeReveal);
  }

  const restoreExternal = startupSelection && startupSelection.packId !== BUILTIN_PACK_ID;
  let entranceStartedAt: number | null = isHidden() || restoreExternal || !actionRegistry.planEntrance().animate
    ? null : performance.now();
  headphones.initFromPreference(
    startupHeadphones,
    performance.now(),
    entranceStartedAt !== null || Boolean(restoreExternal) || isHidden(),
    startupHeadphoneColor,
  );
  const inputs = new Map<string, KeyMotion>();
  const motions = new Map<KeyPlacement, KeyMotion>();
  const mouseButtons: Record<MouseButton, MouseButtonMotion> = {
    left: { held: false, progress: 0, completingTap: false },
    right: { held: false, progress: 0, completingTap: false },
    middle: { held: false, progress: 0, completingTap: false },
  };
  const mouseClickEffects: MouseClickEffect[] = [];
  const left: HandMotion = { target: null, pose: null, from: null, travel: 1, keyDistance: 0 };
  const right: HandMotion = { ...left };
  const headRub: HeadRubMotion = { x: 0, y: 0, amount: 0 };
  const cheekPinch: CheekPinchMotion = { x: 0, y: 0, amount: 0, returning: false };
  let hitRegions: readonly HitRegion[] = [];
  let headRubGesture: HeadRubGesture | null = null;
  let cheekPinchGesture: HeadRubGesture | null = null;
  let pendingKeyTap: PendingKeyTap | null = null;
  let pointer: MousePosition | null = null;
  let nativeMouse = false;
  let mouseIdleTimer: number | undefined;
  let mouseIdleAt = 0;
  let lastMouseMoveAt = -Infinity;
  let mouseScaleX = 1;
  let mouseScaleY = 1;
  let typingZone: 'main' | 'side' | null = null;
  let typingZoneUntil = -Infinity;
  let hoverHoldUntil = -Infinity;
  let typingIdleTimer: number | undefined;
  const typingOffset = { x: 0, y: 0 };
  const typingGaze = { x: 0, y: 0 };
  let typingReady = 0;
  let mouseSwing = 0;
  let frameId: number | null = null;
  let heldFrameTimer: number | undefined;
  let holdUntil = 0;
  let previousTime = 0;
  let typingStartedAt = -Infinity;
  let lastKeyPressAt = -Infinity;
  let sweat: { startedAt: number; lastPressAt: number } | null = null;
  let lastActivityAt = performance.now();
  let activeIdle: { kind: IdleKind; startedAt: number; manual?: boolean } | null = null;
  let idleExit: IdleExit | null = null;
  let pendingSleep = false;
  // Camera presence: the owner left the desk, and/or the pet fell asleep and only a click wakes it.
  let ownerAway = false;
  let napLocked = false;
  // The camera sees the owner asleep at the desk (eyes closed for a while).
  let ownerAsleep = false;
  // The owner just came back while the pet was slacking: it keeps slacking for
  // caughtDelayMs, ignoring keyboard & mouse, then notices it is being watched.
  let noticing = false;
  let ownerOnPhone = false;
  // The owner's eyes have been closed for a few seconds: nobody is watching, so the pet slacks off.
  let ownerEyesShut = false;
  let caughtTimer: number | undefined;
  let cameraDiagnostics = '';
  // Eye tracking.
  const gazeModel = loadGazeModel();
  let lastGaze: { features: GazeFeatures; at: number } | null = null;
  let gazeOnPet = false;
  let lookingSince: number | null = null;
  let lookMisses = 0;
  let stareHandled = false;
  let lastLookedAt = performance.now();
  // Boss mode: not looked at for bossIdleMs, so the bears slack off even while the owner types.
  let unwatchedSlacking = false;
  let greetStartedAt: number | null = null;
  // The owner smiles (at the bears): they smile back for as long as the owner keeps smiling.
  let ownerSmiling = false;
  let smileBack = false;
  let lastGreetAt = -Infinity;
  let petGeometry: { pet: ScreenRect; monitors: ScreenRect[] } | null = null;
  let geometryRequestedAt = -Infinity;
  let calibration: { step: number; total: number; collecting: boolean; target: ScreenPoint | null;
    samples: { features: GazeFeatures; target: ScreenPoint }[] } | null = null;
  let gazeMessage: string | undefined;
  // Dragging the pet means looking at it: once it settles in its new spot, that spot is a sample too.
  let lastPetPointerAt = -Infinity;
  let dragSampleDueAt: number | null = null;
  let cameraEnabled = false;
  let cameraPresence: CameraPresence | null = null;
  let cameraStatus: { status: CameraStatus; detail?: string } = { status: 'off' };
  let lastLongIdle: LongIdleKind | null = null;
  let lastShortIdleEndedAt = -Infinity;
  let shortIdleAttemptedForAt = -1;
  let shortIdleDelayMs = randomShortIdleDelay();
  let idleTimer: number | undefined;
  let idleTimerAt = Infinity;
  let fishingFrameVisible = false;
  let restReminder: RestReminder | null = null;
  let restDueAt = Infinity;
  let restTimer: number | undefined;

  function clearRestTimer(): void {
    window.clearTimeout(restTimer);
    restTimer = undefined;
  }

  function armRestTimer(at: number): void {
    clearRestTimer();
    if (!Number.isFinite(at) || isHidden() || exitStartedAt !== null) return;
    const delay = Math.min(2_147_483_647, Math.max(1, Math.ceil(at - performance.now())));
    restTimer = window.setTimeout(() => {
      restTimer = undefined;
      if (performance.now() < at) armRestTimer(at);
      else render();
    }, delay);
  }

  function restartRestTimer(now: number): void {
    restDueAt = restPreferences.enabled ? now + restPreferences.minutes * 60_000 : Infinity;
    armRestTimer(restDueAt);
  }

  function finishRestReminder(now: number): void {
    if (!restReminder) return;
    restReminder = null;
    restButton.hidden = true;
    restartRestTimer(now);
  }

  function dismissRestReminder(now: number, stretch: boolean): void {
    if (restReminder?.phase === 'vector') {
      activeVectorRuntime?.controller.stopTimeline();
      finishRestReminder(now);
      lastActivityAt = now;
      vectorIdle = undefined;
      if (stretch) startVectorAction(actionRegistry.restReminderAcknowledgeAction(), now);
      scheduleMotion();
      return;
    }
    if (restReminder?.phase !== 'rubbing' || activeIdle?.kind !== 'cheekRub') return;
    restReminder = { phase: 'closing', rubbingElapsedMs: now - activeIdle.startedAt, stretch };
    restButton.hidden = true;
    clearRestTimer();
    beginIdleExit(now);
    scheduleMotion();
  }

  function advanceRestReminder(now: number): boolean {
    if (isHidden() || exitStartedAt !== null || entranceStartedAt !== null) return false;
    if (activeVectorRuntime) {
      if (restReminder?.phase === 'vector') {
        if (restReminder.respondBy === null && now >= restReminder.startedAt + restReminderButtonDelayMs) {
          restReminder.respondBy = now + restReminderResponseMs;
          restButton.hidden = false;
          armRestTimer(restReminder.respondBy);
        } else if (restReminder.respondBy !== null && now >= restReminder.respondBy) {
          dismissRestReminder(now, false);
        }
      } else if (now >= restDueAt && !vectorPointerGesture && !pendingKeyTap && !vectorHandoff) {
        restDueAt = Infinity;
        restReminder = { phase: 'vector', startedAt: now, respondBy: null };
        activeVectorRuntime.controller.stopTimeline();
        startVectorAction(actionRegistry.restReminderStartAction(), now);
        armRestTimer(now + restReminderButtonDelayMs);
        scheduleIdleTick(now);
      }
      return false;
    }
    if (restReminder?.phase === 'rubbing' && activeIdle?.kind === 'cheekRub') {
      if (restReminder.respondBy === null) {
        if (now - activeIdle.startedAt >= restReminderButtonDelayMs) {
          restReminder.respondBy = now + restReminderResponseMs;
          restButton.hidden = false;
          armRestTimer(restReminder.respondBy);
        }
      } else if (now >= restReminder.respondBy) {
        dismissRestReminder(now, false);
        return true;
      }
      return false;
    }
    if (restReminder) {
      if (activeIdle || idleExit) return false;
      if (restReminder.phase === 'closing' && restReminder.stretch) {
        restReminder = { phase: 'stretching' };
        startIdle('stretch', now, true);
        scheduleIdleTick(now);
        scheduleMotion();
        return true;
      }
      finishRestReminder(now);
      return false;
    }
    if (now < restDueAt || characterSwitch || selectedCharacter !== character || idleExit
      || isManualInteractionActive() || headphones.isTransitioning() || pendingExit
      || headRubGesture || cheekPinchGesture || pendingKeyTap) return false;
    if (activeIdle) {
      beginIdleExit(now);
    } else if (headphones.requestTakeOffFor({ kind: 'restReminder' }, now)) {
      stopHeadRub();
      stopCheekPinch(true);
      clearInput(true, true);
      updateSceneLabel();
    } else {
      restDueAt = Infinity;
      restReminder = { phase: 'rubbing', respondBy: null };
      stopCheekPinch(true);
      clearInput(true, true);
      startIdle('cheekRub', now, true);
      armRestTimer(now + restReminderButtonDelayMs);
      scheduleIdleTick(now);
    }
    scheduleMotion();
    return true;
  }

  function setRestPreferences(next = defaultRestReminder): void {
    if (restPreferences.enabled === next.enabled && restPreferences.minutes === next.minutes
      && restPreferences.condition === next.condition) return;
    restPreferences = next;
    const now = performance.now();
    if (!restReminder) restartRestTimer(now);
    else if (!next.enabled && (restReminder.phase === 'rubbing' || restReminder.phase === 'vector')) dismissRestReminder(now, false);
    else if (!next.enabled && restReminder.phase === 'closing') restReminder.stretch = false;
  }

  restButton.addEventListener('click', () => {
    if ((restReminder?.phase !== 'rubbing' && restReminder?.phase !== 'vector') || restReminder.respondBy === null) return;
    const now = performance.now();
    dismissRestReminder(now, now < restReminder.respondBy);
    render();
  });
  for (const event of ['pointerenter', 'pointerleave', 'pointerdown', 'pointerup', 'focus', 'blur']) {
    restButton.addEventListener(event, () => {
      if (!restButton.hidden) scheduleMotion();
    });
  }

  function clearKeyProjections(): void {
    if (canvasProjections.length) {
      clearCanvasKeyProjections(canvasProjections);
      if (!isHidden()) queueMicrotask(render);
    }
    clearDomKeyProjections(projectionLayer);
  }

  function clearMouseClickEffects(recentMs?: number): void {
    if (!mouseClickEffects.length) return;
    if (recentMs === undefined) {
      mouseClickEffects.length = 0;
      return;
    }
    const cutoff = performance.now() - recentMs;
    for (let index = mouseClickEffects.length - 1; index >= 0; index--) {
      if (mouseClickEffects[index].startedAt >= cutoff) mouseClickEffects.splice(index, 1);
    }
  }

  function hasHeldMouseButton(): boolean {
    return mouseButtons.left.held || mouseButtons.right.held || mouseButtons.middle.held;
  }

  function resetMouseButtons(immediate = false): void {
    for (const button of mouseButtonOrder) {
      const motion = mouseButtons[button];
      motion.held = false;
      motion.completingTap = false;
      if (immediate) {
        motion.progress = 0;
        workstation.mouseButtons[button] = 0;
      }
    }
  }

  function setProjectionEnabled(enabled: boolean): void {
    projectionEnabled = enabled;
    if (!enabled) clearKeyProjections();
  }

  function setKeyboardLayout(next: KeyboardLayout): void {
    if (workstation.keyboardLayout === next) return;
    const prevHome = mouseHomeFor(workstation.keyboardLayout);
    const nextHome = mouseHomeFor(next);
    workstation.keyboardLayout = next;
    mouse.x = Math.max(nextHome.x - 10, Math.min(nextHome.x + 10, mouse.x + (nextHome.x - prevHome.x)));
    inputs.clear();
    motions.clear();
    depths.clear();
    gazeKey = undefined;
    finishKeyTap(false);
    clearKeyProjections();
    clearMouseClickEffects();
    if (left.target === 'mouse') left.from = null;
    else updateHand(left, null, 0);
    updateHand(right, null, 0);
    clearTypingIdle();
    scheduleMotion();
  }

  function fishingMotionAt(now: number): FishingMotion | null {
    if (activeIdle?.kind === 'fishing') {
      const elapsedMs = now - activeIdle.startedAt;
      return { elapsedMs, amount: Math.min(1, elapsedMs / fishingEnterMs) };
    }
    if (idleExit?.kind !== 'fishing') return null;
    const remaining = 1 - (now - idleExit.at) / fishingExitMs;
    if (remaining <= 0) {
      idleExit = null;
      return null;
    }
    const { elapsedMs } = idleExit;
    return { elapsedMs, amount: Math.min(1, elapsedMs / fishingEnterMs) * remaining };
  }

  function isFishingVisible(fishing: FishingMotion | null): fishing is FishingMotion {
    return fishing !== null && fishing.amount > 0;
  }

  function currentDeskIdleAt(now: number): DeskIdlePose | null {
    if (activeIdle && activeIdle.kind !== 'fishing') {
      return deskIdlePoseAt(activeIdle.kind, now - activeIdle.startedAt, character);
    }
    if (idleExit?.kind === 'desk') {
      const pose = deskIdleExitPoseAt(idleExit.from, now - idleExit.at);
      if (!pose) idleExit = null;
      return pose;
    }
    return null;
  }

  function pickLongIdle(now: number): IdleKind {
    // Late at night (23:00-05:00), after 2 minutes, or after 8 minutes of inactivity, go straight to sleeping on the desk; at normal hours, alternate between slacking off and sneaking a look at the phone.
    if (isLateNight() || now - lastActivityAt >= deepSleepIdleMs) return 'sleep';
    const next: LongIdleKind = lastLongIdle
      ? (lastLongIdle === 'fishing' ? 'phone' : 'fishing')
      : (Math.random() < 0.5 ? 'fishing' : 'phone');
    lastLongIdle = next;
    return next;
  }

  function nextShortIdleAt(): number {
    if (shortIdleAttemptedForAt === lastActivityAt) return Infinity;
    return Math.max(lastActivityAt + shortIdleDelayMs, lastShortIdleEndedAt + shortIdleCooldownMs);
  }

  function startVectorAction(action: ActionRegistration | undefined, now: number): void {
    if (action && activeVectorRuntime?.controller.startTimeline(action, now)) scheduleMotion();
  }

  function updateVectorActions(now: number): void {
    if (!activeVectorRuntime) return;
    const controller = activeVectorRuntime.controller;
    if (restReminder || vectorPointerGesture || controller.isPointerActive || inputs.size || hasHeldMouseButton()) return;
    // Manual actions finish first. A higher priority idle may replace a looping idle.
    if (controller.isAnimating && (!vectorIdle || controller.activeTimelineActionId !== vectorIdle.action.id)) return;
    const idle = actionRegistry.pickIdleAction(now - lastActivityAt);
    if (idle && idle !== vectorIdle) {
      vectorIdle = idle;
      const { action } = idle;
      const behavior = action.behavior;
      startVectorAction(idle.loop && isTimelineBehavior(behavior)
        ? { ...action, behavior: { ...behavior, loop: true } } : action, now);
    } else if (!controller.isAnimating) {
      const picked = actionRegistry.tryPickRandomAction(now, lastActivityAt, Math.random);
      startVectorAction(picked?.action, now);
    }
  }

  function nextIdleWaitMs(now: number): number {
    if (activeVectorRuntime) {
      const blink = activeVectorRuntime.nextBlinkDelay(runtimeHost.memberId, now);
      if (restReminder) return Math.min(blink, reducedMotion.matches ? Infinity : restReminderTitleFrameMs);
      if (vectorPointerGesture || inputs.size || hasHeldMouseButton()) return blink;
      const elapsed = now - lastActivityAt;
      const next = actionRegistry.index.idle.find(entry => entry.afterMs > elapsed);
      const idleDue = actionRegistry.pickIdleAction(elapsed) !== vectorIdle ? 0 : (next?.afterMs ?? Infinity) - elapsed;
      return Math.min(blink, idleDue, actionRegistry.nextRandomCheckAt(now, lastActivityAt) - now);
    }
    const longIdleAt = actionRegistry.hasIdleActions() ? lastActivityAt + longIdleDelay() : Infinity;
    const shortIdleAt = actionRegistry.hasRandomActions() ? nextShortIdleAt() : Infinity;
    return Math.min(longIdleAt, shortIdleAt) - now;
  }

  function startIdle(kind: IdleKind, now: number, manual = false): void {
    activeIdle = manual ? { kind, startedAt: now, manual: true } : { kind, startedAt: now };
    // With the camera feature on, every nap only ends with a click (pat / pinch) on the pet.
    napLocked = kind === 'sleep' && cameraEnabled;
    if (cameraEnabled) publishPresence();
    if ((kind === 'fishing' || kind === 'phone') && restPreferences.enabled && restPreferences.condition === 'noFishing') {
      restartRestTimer(now);
    }
    pendingSleep = false;
    clearKeyProjections();
    clearMouseClickEffects();
    updateSceneLabel();
    status.textContent = restReminder?.phase === 'rubbing' ? restReminderAnnouncement() : idleDescription(character, kind);
  }

  function beginIdleExit(now: number, queueSleep = false, keepManual = true): void {
    if (!activeIdle) return;
    const elapsedMs = now - activeIdle.startedAt;
    const manual = keepManual && Boolean(activeIdle.manual);
    if (isShortIdle(activeIdle.kind)) lastShortIdleEndedAt = now;
    if (activeIdle.kind === 'fishing') {
      idleExit = { kind: 'fishing', at: now, elapsedMs };
    } else {
      const from = deskIdlePoseAt(activeIdle.kind, elapsedMs, character);
      idleExit = from ? { kind: 'desk', at: now, from, ...(manual ? { manual: true } : {}) } : null;
    }
    if (activeIdle.kind === 'sleep') napLocked = false;
    const previousText = idleDescription(character, activeIdle.kind);
    activeIdle = null;
    pendingSleep = queueSleep;
    if (status.textContent === previousText || status.textContent === restReminderAnnouncement()) status.textContent = '';
    updateSceneLabel();
  }

  function armIdleTimer(now: number, waitMs: number): void {
    if (!Number.isFinite(waitMs)) return;
    const delay = Math.min(2_147_483_647, Math.max(1, Math.ceil(waitMs)));
    idleTimerAt = now + delay;
    idleTimer = window.setTimeout(updateIdleScene, delay);
  }

  function scheduleIdleTick(now: number): void {
    window.clearTimeout(idleTimer);
    idleTimer = undefined;
    idleTimerAt = Infinity;
    if (isHidden() || entranceStartedAt !== null || exitStartedAt !== null) return;

    if (activeVectorRuntime) {
      // While a timeline is playing drawFrame evaluates new deadlines itself.
      if (!vectorHandoff && !activeVectorRuntime.controller.isAnimating) armIdleTimer(now, nextIdleWaitMs(now));
      return;
    }
    if (!activeIdle) {
      if (pendingSleep || idleExit) return;
      armIdleTimer(now, nextIdleWaitMs(now));
      return;
    }

    // Leave pose deadlines and the end of each action on their original clock.
    const interval = adaptive ? idleInterval(deskIdleFrameMs, activeIdle.kind === 'sleep', lowPowerMode) : deskIdleFrameMs;
    if (restReminder?.phase === 'rubbing') {
      const elapsed = now - activeIdle.startedAt;
      const titleWait = reducedMotion.matches ? Infinity : restReminderTitleFrameMs - elapsed % restReminderTitleFrameMs;
      const nextFrameAt = now + Math.min(interval, titleWait);
      const time = performance.now();
      armIdleTimer(time, nextFrameAt - time);
      return;
    }

    if (isShortIdle(activeIdle.kind)) {
      const action = shortIdleActions[activeIdle.kind];
      const elapsed = now - activeIdle.startedAt;
      const remaining = action.durationMs - elapsed;
      if (remaining <= 0) {
        beginIdleExit(now);
        scheduleMotion();
        return;
      }
      if ('nextFrameIn' in action) {
        armIdleTimer(now, action.nextFrameIn(elapsed));
        return;
      }
      const enterMs = deskIdleEnterMs[activeIdle.kind];
      if (elapsed < enterMs) scheduleMotion();
      const wait = elapsed < enterMs ? enterMs - elapsed : interval;
      armIdleTimer(now, Math.min(wait, remaining));
      return;
    }

    const deepSleepRemaining = activeIdle.kind !== 'sleep' ? lastActivityAt + deepSleepIdleMs - now : Infinity;
    if (deepSleepRemaining <= 0) {
      beginIdleExit(now, true);
      scheduleMotion();
      return;
    }

    const elapsed = now - activeIdle.startedAt;
    const enterMs = idleEnterDuration(activeIdle.kind);
    if (elapsed < enterMs) scheduleMotion();
    const wait = elapsed < enterMs
      ? enterMs - elapsed
      : activeIdle.kind === 'fishing'
        ? fishingFrameMs - (elapsed - fishingCycleStartMs + fishingEntryOffsetMs) % fishingFrameMs
        : interval;
    armIdleTimer(now, Math.min(wait, deepSleepRemaining));
  }

  function render(): void {
    // Settings and resize events can still arrive after the caches are released.
    if (isHidden() && exitStartedAt === null && !pendingExit) return;
    drawFrame();
    syncPassThroughHover();
    if (frameBuffer) {
      if (canvasProjections.length) {
        ctx.save();
        ctx.setTransform(canvas.width / scene.width, 0, 0, canvas.height / scene.height, 0, 0);
        drawCanvasKeyProjections(ctx, canvasProjections, performance.now());
        ctx.restore();
      }
      // Replace the entire visible bitmap, including transparent pixels.
      displayContext.drawImage(frameBuffer, 0, 0);
      queueNativeFrame();
    }
  }

  function queueNativeFrame(): void {
    if (!tauri || !frameBuffer || !nativeFrameEnabled || isHidden()) return;
    nativeFrameDirty = true;
    if (nativeFrameTimer !== undefined || nativeFramePending) return;

    nativeFrameTimer = window.setTimeout(() => {
      nativeFrameTimer = undefined;
      void sendNativeFrame();
    }, 1000 / 30);
  }

  async function sendNativeFrame(): Promise<void> {
    if (!tauri || !frameBuffer || !nativeFrameDirty) return;
    nativeFrameDirty = false;
    nativeFramePending = true;
    try {
      const { width, height } = frameBuffer;
      const rgba = ctx.getImageData(0, 0, width, height).data;
      const packet = new Uint8Array(9 + rgba.length);
      const header = new DataView(packet.buffer);
      header.setUint32(0, width, true);
      header.setUint32(4, height, true);
      header.setUint8(8, sceneOpacity);
      packet.set(rgba, 9);
      await tauri.core.invoke('present_pet_frame', packet.buffer);
      nativeFrameVisible = true;
    } catch (error) {
      nativeFrameEnabled = false;
      console.error('Failed to present the pet frame', error);
      if (nativeFrameVisible) {
        void tauri.core.invoke('present_pet_frame', new ArrayBuffer(0)).catch(console.error);
      }
    } finally {
      nativeFramePending = false;
      if (nativeFrameDirty) queueNativeFrame();
    }
  }

  function drawFrame(): void {
    const now = performance.now();
    holdUntil = 0;
    if (frameBuffer) ctx.reset?.();
    ctx.setTransform(canvas.width / scene.width, 0, 0, canvas.height / scene.height, 0, 0);
    ctx.clearRect(0, 0, scene.width, scene.height);

    const memberAccessories = (memberId: string): Readonly<Record<string, SavedAccessoryState>> | null => {
      if (!activeVectorRuntime) return null;
      const prefix = `${runtimeHost.packId}:${memberId}:`;
      let result: Record<string, SavedAccessoryState> | null = null;
      for (const [key, state] of Object.entries(accessoryStates)) {
        if (!key.startsWith(prefix)) continue;
        result ??= Object.create(null) as Record<string, SavedAccessoryState>;
        result[key.slice(prefix.length)] = state;
      }
      return result;
    };

    const buildFrame = (overrides: Partial<MemberFrame> = {}): MemberFrame => ({
      memberId: runtimeHost.memberId,
      nowMs: now,
      facing: 'left',
      workstation,
      leftPaw: left.pose,
      rightPaw: right.pose,
      headRub,
      sweat: null,
      greet: greetAmount(now),
      gazeOffset: typingGaze,
      typingOffset,
      cleanFrame: false,
      headphones: activeVectorRuntime ? null : headphones.frameState(),
      accessories: memberAccessories(overrides.transition?.kind === 'handoff'
        ? overrides.transition.fromMemberId : runtimeHost.memberId),
      partnerAccessories: overrides.transition?.kind === 'handoff'
        ? memberAccessories(overrides.transition.toMemberId) : null,
      ...overrides,
    });

    if (exitStartedAt !== null) {
      const elapsed = Math.min(now - exitStartedAt, exitDuration);
      fishingFrameVisible = false;
      const transition = { kind: 'exit' as const, elapsedMs: elapsed, memberId: runtimeHost.memberId };
      hitRegions = runtimeHost.draw(ctx, buildFrame({ transition }));
      holdUntil = exitStartedAt + runtimeHost.transitionHoldUntil(transition);
      return;
    }
    if (entranceStartedAt !== null) {
      const elapsed = now - entranceStartedAt;
      if (elapsed < actionRegistry.planEntrance().durationMs) {
        fishingFrameVisible = false;
        const transition = { kind: 'entrance' as const, elapsedMs: elapsed, memberId: runtimeHost.memberId };
        hitRegions = runtimeHost.draw(ctx, buildFrame({ transition }));
        holdUntil = entranceStartedAt + runtimeHost.transitionHoldUntil(transition);
        return;
      }
      endEntrance(now);
    }
    if (activeVectorRuntime) {
      const facing = gazeKey ? keyPosition(gazeKey, workstation.devicesFacePet).facing : 'left';
      if (vectorHandoff) {
        const elapsedMs = now - vectorHandoff.startedAt;
        if (elapsedMs < vectorHandoff.duration) {
          const transition = {
            kind: 'handoff' as const, fromMemberId: vectorHandoff.from, toMemberId: runtimeHost.memberId, elapsedMs,
          };
          hitRegions = runtimeHost.draw(ctx, buildFrame({ facing, transition }));
          holdUntil = vectorHandoff.startedAt + runtimeHost.transitionHoldUntil(transition);
          return;
        }
        vectorHandoff = null;
        lastActivityAt = now;
      }
      advanceRestReminder(now);
      updateVectorActions(now);
      hitRegions = runtimeHost.draw(ctx, buildFrame({ facing, cleanFrame: true }));
      if (restReminder?.phase === 'vector') {
        drawRestReminderTitle(ctx, now - restReminder.startedAt, reducedMotion.matches);
        if (restReminder.respondBy !== null) {
          drawRestReminderButton(ctx, restButton, reducedMotion.matches, now - restReminder.respondBy + restReminderResponseMs);
        }
      }
      drawMouseClickEffects(ctx, mouseClickEffects, runtimeHost.deviceTheme.mouse === 'pink', now, scene.width);
      return;
    }
    advanceHeadphones(now);
    if (exitStartedAt !== null) {
      const elapsed = Math.min(now - exitStartedAt, exitDuration);
      fishingFrameVisible = false;
      const transition = { kind: 'exit' as const, elapsedMs: elapsed, memberId: runtimeHost.memberId };
      hitRegions = runtimeHost.draw(ctx, buildFrame({ transition, headphones: null }));
      holdUntil = exitStartedAt + runtimeHost.transitionHoldUntil(transition);
      return;
    }
    updateCharacterSwitch(now);
    // Sweat already keeps animation frames running throughout its fade.
    if (sweat && now - sweat.lastPressAt >= rapidKeyGapMs + sweatFadeMs) sweat = null;
    const sweatMotion = sweat && {
      elapsedMs: now - sweat.startedAt,
      opacity: 1 - Math.min(1, Math.max(0, (now - sweat.lastPressAt - rapidKeyGapMs) / sweatFadeMs)),
    };
    let fishing = fishingMotionAt(now);
    let deskIdle = currentDeskIdleAt(now);
    if (!headphones.isTransitioning() && advanceRestReminder(now)) {
      fishing = fishingMotionAt(now);
      deskIdle = currentDeskIdleAt(now);
    }
    if (!headphones.isTransitioning() && !fishing && !deskIdle && !activeIdle
      && pendingSleep && !characterSwitch && !isHidden()) {
      if (requestStartIdle('sleep', now, false)) {
        deskIdle = currentDeskIdleAt(now);
        scheduleIdleTick(now);
      }
    }
    // Resolve idle exits and queued actions before deciding whether the headset can return.
    // This may be the last scheduled frame after waking from a long idle.
    if (headphones.onBlockerFinished(now, isHeadphonePutOnBlocked())) {
      clearInput(true, true);
      updateSceneLabel();
      scheduleMotion();
    }
    if (headphones.isTransitioning()) {
      fishingFrameVisible = false;
      hitRegions = runtimeHost.draw(ctx, buildFrame());
      return;
    }
    const amount = isFishingVisible(fishing) ? fishing.amount : 0;
    const facing = gazeKey ? keyPosition(gazeKey, workstation.devicesFacePet).facing : 'left';
    const pinkMouse = runtimeHost.deviceTheme.mouse === 'pink';
    if (characterSwitch) {
      fishingFrameVisible = false;
      const elapsed = now - characterSwitch.startedAt;
      const transition = {
        kind: 'handoff' as const,
        fromMemberId: runtimeHost.memberId,
        toMemberId: legacyCharacterToRef(characterSwitch.to).memberId,
        elapsedMs: elapsed,
      };
      hitRegions = runtimeHost.draw(ctx, buildFrame({ facing, transition }));
      holdUntil = characterSwitch.startedAt + runtimeHost.transitionHoldUntil(transition);
      return;
    }
    if (cheekPinch.amount > 0) {
      fishingFrameVisible = false;
      hitRegions = runtimeHost.draw(ctx, buildFrame({ sweat: sweatMotion, cheekPinch }));
      return;
    }
    fishingFrameVisible = amount >= fishingHandoff;
    if (deskIdle?.kind === 'makeup') {
      hitRegions = runtimeHost.draw(ctx, buildFrame({ sweat: sweatMotion, deskIdle }));
      return;
    }
    if (deskIdle?.kind === 'cheekRub') {
      const reminder = restReminder;
      const exit = reminder?.phase === 'closing' && idleExit?.kind === 'desk' && idleExit.from.kind === 'cheekRub'
        ? { elapsed: now - idleExit.at, duration: cheekRubExitDuration(idleExit.from.pose) }
        : null;
      const offset = reminder?.phase === 'rubbing' ? restReminderSceneOffset
        : exit ? restReminderSceneOffset * (1 - smoothStep(exit.elapsed / exit.duration)) : 0;
      hitRegions = runtimeHost.draw(ctx, buildFrame({ sweat: sweatMotion, deskIdle, sceneOffsetY: offset }));
      if (reminder?.phase === 'rubbing' && activeIdle) {
        drawRestReminderTitle(ctx, now - activeIdle.startedAt, reducedMotion.matches);
        if (reminder.respondBy !== null) {
          const bubbleElapsed = now - reminder.respondBy + restReminderResponseMs;
          drawRestReminderButton(ctx, restButton, reducedMotion.matches, bubbleElapsed);
        }
      } else if (reminder?.phase === 'closing' && exit) {
        drawRestReminderTitle(ctx, reminder.rubbingElapsedMs + exit.elapsed, reducedMotion.matches, exit.elapsed);
      }
      return;
    }
    if (deskIdle?.kind === 'stretch') {
      hitRegions = runtimeHost.draw(ctx, buildFrame({ facing, sweat: sweatMotion, deskIdle }));
      if (!deskIdle.pose.artwork) drawMouseClickEffects(ctx, mouseClickEffects, pinkMouse, now, scene.width);
      return;
    }
    if (!fishing || amount === 0) {
      hitRegions = runtimeHost.draw(ctx, buildFrame({ sweat: sweatMotion, deskIdle, cleanFrame: true }));
      drawMouseClickEffects(ctx, mouseClickEffects, pinkMouse, now, scene.width);
      return;
    }

    hitRegions = runtimeHost.draw(ctx, buildFrame({
      sweat: sweatMotion,
      fishing: { amount, elapsedMs: fishing.elapsedMs, exiting: idleExit?.kind === 'fishing' },
    }));
    if (!fishingFrameVisible) {
      drawMouseClickEffects(ctx, mouseClickEffects, pinkMouse, now, scene.width);
    }
  }

  function syncCharacter(): Character {
    return characters.querySelector<HTMLInputElement>('input:checked')?.value === '布布' ? '布布' : '一二';
  }

  function updateSceneLabel(): void {
    if (activeVectorRuntime) {
      canvas.setAttribute('aria-label', t(runtimeHost.member.name));
      return;
    }
    const name = characterName(character);
    const label = exitStartedAt !== null || pendingExit ? t('{name} is kicking off the desk to clock out', { name })
      : entranceStartedAt !== null ? t('{name} is popping up from behind the keyboard', { name })
      : characterSwitch ? t('{name} is handing over to {other}', { name, other: characterName(characterSwitch.to) })
      : headphones.phase === 'puttingOn' ? t('{name} is putting on headphones', { name })
      : headphones.phase === 'takingOff' ? t('{name} is taking off headphones', { name })
      : cheekPinchGesture ? t("{name}'s cheek is being pinched", { name })
      : activeIdle === null
        ? (headphones.isVisiblyWorn()
          ? t('{name} is sitting at the keyboard and mouse with headphones on', { name })
          : t('{name} is sitting at the keyboard and mouse', { name }))
        : idleDescription(character, activeIdle.kind);
    canvas.setAttribute('aria-label', label);
  }

  // The exit animation ends only here: when it finishes, the character is switched, or the window is hidden.
  function endEntrance(now = performance.now()): void {
    if (entranceStartedAt === null) return;
    entranceStartedAt = null;
    lastActivityAt = now;
    updateSceneLabel();
  }

  function updateCharacterSwitch(now: number): void {
    if (!characterSwitch && selectedCharacter === character) return;

    if (characterSwitch && now - characterSwitch.startedAt >= characterSwitchMs) {
      character = characterSwitch.to;
      syncActiveMember(legacyCharacterToRef(character).memberId);
      characterSwitch = null;
      updateSceneLabel();
      status.textContent = t('Selected {name}', { name: characterName(character) });
    }
    // If switched back quickly, finish the current handoff first, then continue with the last selection.
    if (!characterSwitch && selectedCharacter !== character && !currentDeskIdleAt(now)
      && !isFishingVisible(fishingMotionAt(now))) {
      const targetMemberId = legacyCharacterToRef(selectedCharacter).memberId;
      const handoffPlan = actionRegistry.planHandoff(runtimeHost.memberId, targetMemberId);
      if (!handoffPlan.animate) {
        headphones.resetToOff(true);
        character = selectedCharacter;
        syncActiveMember(targetMemberId);
        updateSceneLabel();
        status.textContent = t('Selected {name}', { name: characterName(character) });
        return;
      }
      // The current selection is authoritative even if it changed during take-off.
      if (headphones.pending?.kind === 'characterSwitch') return;
      if (headphones.requestTakeOffFor({ kind: 'characterSwitch' }, now)) {
        updateSceneLabel();
        scheduleMotion();
        return;
      }
      characterSwitch = { to: selectedCharacter, startedAt: now };
      updateSceneLabel();
      status.textContent = t('Switching to {name}', { name: characterName(selectedCharacter) });
    }
  }

  function isHeadphonePutOnBlocked(): boolean {
    return (
      isHidden()
      || exitStartedAt !== null
      || pendingExit
      || entranceStartedAt !== null
      || activeVectorRuntime !== null
      || characterSwitch !== null
      || selectedCharacter !== character
      || restReminder !== null
      || pendingSleep
      || activeIdle !== null
      || idleExit !== null
      || headRubGesture !== null
      || cheekPinchGesture !== null
      || cheekPinch.amount > 0
    );
  }

  function isInteractionBlocked(): boolean {
    return isManualInteractionActive() || headphones.isTransitioning() || pendingExit;
  }

  function beginExitAnimation(now: number): void {
    pendingExit = false;
    exitStartedAt = now;
    windowVisible = true;
    syncPassThroughHover();
    updateSceneLabel();
    scheduleMotion();
  }

  function requestStartIdle(kind: IdleKind, now: number, manual = false): boolean {
    if (actionRequiresHeadphonesOff(kind)
      && headphones.requestTakeOffFor({ kind: 'idle', idleKind: kind, manual }, now)) {
      stopHeadRub();
      stopCheekPinch(true);
      clearInput(true, true);
      updateSceneLabel();
      scheduleMotion();
      return false;
    }
    startIdle(kind, now, manual);
    return true;
  }

  function applyAccessoryPreferences(prefs: PetPreferences): void {
    accessoryStates = { ...(prefs.accessories ?? {}) };
    const savedHp = accessoryStates[accessoryStorageKey('builtin', '', BUILTIN_AIRPODS_MAX_ID)];
    const hpEnabled = savedHp ? Boolean(savedHp.enabled) : Boolean(prefs.headphones);
    const hpColor = savedHp && isAirPodsMaxColor(savedHp.variant) ? savedHp.variant : null;
    const colorChanged = headphones.configuredColor !== hpColor;
    headphones.setConfiguredColor(hpColor);
    if (hpEnabled !== headphones.desired) {
      setHeadphonesEnabled(hpEnabled);
    } else if (colorChanged || activeVectorRuntime) {
      render();
    }
  }

  function setHeadphonesEnabled(enabled: boolean): void {
    const now = performance.now();
    if (activeVectorRuntime) {
      headphones.desired = enabled;
      headphones.pausedForBlocker = enabled;
      return;
    }
    if (exitStartedAt !== null || pendingExit) {
      headphones.desired = enabled;
      return;
    }
    if (activeIdle && !restReminder && !actionRequiresHeadphonesOff(activeIdle.kind)) {
      activeIdle = null;
      idleExit = null;
    }
    const blockedNow = isHeadphonePutOnBlocked();
    if (!blockedNow) {
      stopHeadRub();
      stopCheekPinch(true);
      resetInput(true, true);
    }
    headphones.setDesired(enabled, now, blockedNow);
    updateSceneLabel();
    render();
    scheduleMotion();
  }

  function advanceHeadphones(now: number): void {
    if (activeVectorRuntime) return;
    const { readyAction, changed } = headphones.advance(now);
    if (changed) updateSceneLabel();
    if (readyAction?.kind === 'exit') {
      beginExitAnimation(now);
      return;
    }
    // Character switches and rest reminders use the latest state in drawFrame.
    if (readyAction?.kind !== 'idle' || isHidden() || exitStartedAt !== null || pendingExit
      || characterSwitch || selectedCharacter !== character || restReminder) return;
    if (readyAction.manual) {
      stopCheekPinch(true);
      // resetInput would synchronously render again before startIdle establishes the blocker.
      clearInput(true, true);
      idleExit = null;
      lastActivityAt = now;
    }
    startIdle(readyAction.idleKind, now, readyAction.manual);
    scheduleIdleTick(now);
    scheduleMotion();
  }

  function updateIdleScene(): void {
    window.clearTimeout(idleTimer);
    idleTimer = undefined;
    idleTimerAt = Infinity;
    if (isHidden() || entranceStartedAt !== null || exitStartedAt !== null || pendingExit) return;

    const now = performance.now();
    if (activeVectorRuntime) {
      render();
      scheduleIdleTick(performance.now());
      return;
    }
    if (headphones.isTransitioning() && !activeIdle) {
      scheduleMotion();
      return;
    }
    if (activeIdle === null) {
      if (pendingSleep || idleExit) {
        scheduleMotion();
        return;
      }
      if (advanceRestReminder(now)) {
        render();
        return;
      }
      // On mouse move, only record the time; compute the next step from the latest activity time when the original timer expires.
      if (now >= lastActivityAt + longIdleDelay()) {
        if (actionRegistry.hasIdleActions()) requestStartIdle(pickLongIdle(now), now, false);
      } else if (now >= nextShortIdleAt()) {
        shortIdleAttemptedForAt = lastActivityAt;
        shortIdleDelayMs = randomShortIdleDelay();
        if (actionRegistry.hasRandomActions() && Math.random() < shortIdleTriggerChance) {
          const picked = actionRegistry.pickWeightedRandomAction(Math.random, (entry) => isShortIdle(entry.action.id));
          if (picked && isShortIdle(picked.action.id)) {
            requestStartIdle(picked.action.id, now, false);
          } else {
            scheduleIdleTick(now);
            return;
          }
        } else {
          scheduleIdleTick(now);
          return;
        }
      } else {
        scheduleIdleTick(now);
        return;
      }
    }
    render();
    scheduleIdleTick(now);
  }

  // Also true while the camera says the owner is away or the pet is in a locked nap:
  // keyboard & mouse are then neither mirrored nor able to wake the pet.
  function isManualInteractionActive(): boolean {
    return Boolean(ownerAway || ownerEyesShut || unwatchedSlacking || napLocked || noticing || activeIdle?.manual || (idleExit?.kind === 'desk' && idleExit.manual));
  }

  function triggerInteraction(kind: ShortIdleKind): void {
    if (exitStartedAt !== null || pendingExit || isHidden() || characterSwitch) return;
    if (!actionRegistry.findMenuAction(kind)) return;
    const now = performance.now();
    endEntrance(now);
    finishRestReminder(now);
    stopHeadRub();
    stopCheekPinch(true);
    clearInput(true, true);
    if (!actionRequiresHeadphonesOff(kind)) headphones.cancelPendingIdle(now);
    activeIdle = null;
    idleExit = null;
    lastActivityAt = now;
    if (requestStartIdle(kind, now, true)) {
      scheduleIdleTick(now);
    }
    render();
    scheduleMotion();
  }

  function recordActivity(): void {
    if (!inputEnabled) return;
    // Typing or moving the mouse proves the owner is here and awake, whatever the camera thinks.
    noteOwnerInput();
    // …but a nap only ends with a click on the pet, and in boss mode only a stare brings them back.
    if (napLocked) return;
    if (unwatchedSlacking) {
      // Still count the typing as activity, so boss-mode slacking never turns into "idle long enough to nap".
      lastActivityAt = performance.now();
      return;
    }
    if (activeVectorRuntime) {
      vectorIdle = undefined;
      if (activeVectorRuntime.controller.activeTimelineActionId && !vectorPointerGesture) {
        activeVectorRuntime.controller.stopTimeline();
        scheduleMotion();
      }
    }
    wakeFromIdle();
  }

  function wakeFromIdle(force = false): void {
    const now = performance.now();
    lastActivityAt = now;
    if (!force && headphones.cancelAutoPending(now)) {
      updateSceneLabel();
      scheduleMotion();
    }
    if (!force && isManualInteractionActive()) return;
    pendingSleep = false;
    if (activeIdle !== null) {
      beginIdleExit(now, false, false);
      scheduleIdleTick(now);
      scheduleMotion();
      return;
    }
    if (!idleExit && idleTimer !== undefined && idleTimerAt > now + nextIdleWaitMs(now)) {
      scheduleIdleTick(now);
    }
  }

  /** Re-translate everything already on screen after the language changed. */
  function applyLanguage(): void {
    translatePage();
    if (tauri) canvas.title = petCanvasTitle();
    updateSceneLabel();
    status.textContent = activeIdle === null ? ''
      : restReminder?.phase === 'rubbing' ? restReminderAnnouncement() : idleDescription(character, activeIdle.kind);
    // Keycap projections are pre-rendered with their legends; the keyboard layer rebuilds itself
    // when it notices the language changed, and canvas labels are chosen per frame.
    clearKeyProjections();
    if (!isHidden()) render();
  }

  function presenceMood(): string | undefined {
    // English keys: the settings window translates the mood into its own language.
    if (napLocked && ownerAsleep) return 'You dozed off, so they are napping too.';
    if (napLocked) return 'Napping until you click the pet.';
    if (activeIdle?.manual && (activeIdle.kind === 'tea' || activeIdle.kind === 'boba')) return 'Having a drink with you.';
    if (activeIdle?.manual && (activeIdle.kind === 'noodle' || activeIdle.kind === 'drumstick')) return 'Having a snack with you.';
    if (ownerAway) return 'Slacking off while you are gone.';
    if (ownerEyesShut) return 'Slacking off while your eyes are closed.';
    if (unwatchedSlacking) return 'Slacking off: you have not looked at them for a while. Stare at them to catch them.';
    if (ownerOnPhone && activeIdle?.kind === 'phone') return 'On the phone, just like you.';
    if (smileBack) return 'Smiling back at you.';
    return undefined;
  }

  function publishPresence(): void {
    const mood = cameraStatus.status === 'watching' ? presenceMood() : undefined;
    publishCameraStatus({
      ...cameraStatus,
      ...(cameraStatus.status === 'watching' ? { present: !ownerAway } : {}),
      ...(mood ? { mood } : {}),
      ...(cameraStatus.status === 'watching' && cameraDiagnostics ? { diagnostics: cameraDiagnostics } : {}),
      gaze: gazeStatus(),
    });
  }

  function longIdleDelay(): number {
    // With the camera on, the owner sitting there without working counts as procrastinating sooner.
    return cameraEnabled && !ownerAway ? Math.min(idleDelayMs, cameraTiming.idleSeconds * 1_000) : idleDelayMs;
  }

  function noteOwnerInput(): void {
    if (!cameraEnabled) return;
    if (cameraPresence) {
      cameraPresence.noteInput();
    } else {
      // Simulated camera (dev): apply what the tracker would report.
      if (ownerAway) handleOwnerBack();
      if (ownerAsleep) handleOwnerAsleep(false);
      if (ownerOnPhone) handleOwnerOnPhone(false);
      if (ownerEyesShut) handleOwnerEyesShut(false);
    }
    // Back and already typing: caught red-handed right away.
    if (noticing) noticeBeingWatched();
  }

  /** The owner is on their phone instead of working: so is the pet. */
  function handleOwnerOnPhone(onPhone: boolean): void {
    ownerOnPhone = onPhone;
    const now = performance.now();
    if (onPhone) {
      if (napLocked || ownerAway || isManualInteractionActive() || activeVectorRuntime || isHidden()
        || exitStartedAt !== null || characterSwitch || entranceStartedAt !== null) return;
      if (activeIdle?.kind === 'phone') return;
      if (!actionRegistry.hasIdleActions()) return;
      finishRestReminder(now);
      resetInput(true, true);
      if (activeIdle) {
        beginIdleExit(now, false, false);
        idleExit = null;
      }
      requestStartIdle('phone', now, false);
      render();
      scheduleIdleTick(now);
      scheduleMotion();
    } else if (activeIdle?.kind === 'phone' && !activeIdle.manual && !ownerAway && !napLocked) {
      // Put the phone away together.
      wakeFromIdle(true);
    }
    publishPresence();
  }

  function cancelNoticing(): void {
    window.clearTimeout(caughtTimer);
    caughtTimer = undefined;
    noticing = false;
  }

  function isSlackingOff(): boolean {
    return Boolean((activeIdle && !activeIdle.manual && activeIdle.kind !== 'sleep') || (idleExit && !isManualInteractionActive()));
  }

  /** Caught slacking: break a sweat and scramble back to the keyboard. */
  function noticeBeingWatched(): void {
    cancelNoticing();
    const wasSlacking = isSlackingOff();
    if (napLocked || ownerAway || ownerEyesShut || isHidden() || exitStartedAt !== null) return;
    if (!wasSlacking) return;
    const now = performance.now();
    wakeFromIdle(true);
    // Reuse the "typing hard" sweat drop as a 2-second "oops, caught!" moment.
    sweat = { startedAt: now, lastPressAt: now + caughtSweatMs };
    scheduleMotion();
    publishPresence();
  }

  /** The camera sees the owner asleep at the desk: the pet dozes off too (and stays asleep until clicked). */
  function handleOwnerAsleep(asleep: boolean): void {
    ownerAsleep = asleep;
    // Never doze off in the middle of eating or drinking along with the owner.
    if (asleep && !napLocked && !ownerAway && cameraEnabled && !activeVectorRuntime && !isHidden() && !activeIdle?.manual
      && exitStartedAt === null && !characterSwitch) {
      cancelNoticing();
      const now = performance.now();
      endEntrance(now);
      finishRestReminder(now);
      stopCheekPinch(true);
      resetInput(true, true);
      lastActivityAt = now;
      if (activeIdle) {
        // Finish the current pose first; the sleep starts after the exit animation.
        beginIdleExit(now, true, false);
      } else {
        idleExit = null;
        requestStartIdle('sleep', now, false);
        render();
      }
      scheduleIdleTick(now);
      scheduleMotion();
    }
    publishPresence();
  }

  /** The camera lost the owner: stop mirroring input and start slacking off right away. */
  function handleOwnerAway(): void {
    if (ownerAway) return;
    cancelNoticing();
    ownerAway = true;
    // Slack off now; nap after awayNapAfterMs.
    startSlackingUnwatched(performance.now(), awayNapAfterMs);
    publishPresence();
  }

  /** Nobody is watching (owner away or eyes shut): stop mirroring input and slack off right away. */
  function startSlackingUnwatched(now: number, napAfterMs: number | null): void {
    if (napLocked || isHidden() || exitStartedAt !== null) return;
    resetInput(true, true);
    // Pretend the desk has been quiet long enough for a long idle now (and, if asked, a nap later).
    const quietFor = napAfterMs === null ? longIdleDelay() : deepSleepIdleMs - napAfterMs;
    lastActivityAt = Math.min(lastActivityAt, now - quietFor);
    vectorIdle = undefined;
    if (!activeIdle && !idleExit && !pendingSleep) scheduleIdleTick(now);
  }

  /** The owner closed their eyes for a few seconds (slack off) or opened them again (notice in 3 s). */
  function handleOwnerEyesShut(shut: boolean): void {
    if (ownerEyesShut === shut) return;
    ownerEyesShut = shut;
    if (shut) {
      cancelNoticing();
      if (!ownerAway) startSlackingUnwatched(performance.now(), null);
    } else if (!ownerAway) {
      startNoticing();
    }
    publishPresence();
  }

  /** The owner is back. A slacking pet gets back to work; a napping pet keeps sleeping. */
  function handleOwnerBack(): void {
    if (!ownerAway) return;
    ownerAway = false;
    if (!ownerEyesShut) startNoticing();
    publishPresence();
  }

  function gazeStatus(): GazeStatus {
    return {
      ready: gazeModel.ready,
      targets: gazeModel.calibrationTargets,
      ...(gazeModel.error !== null ? { error: Math.round(gazeModel.error) } : {}),
      ...(calibration ? { calibrating: { step: calibration.step + 1, total: calibration.total } } : {}),
      ...(gazeMessage ? { message: gazeMessage } : {}),
      onPet: gazeOnPet,
    };
  }

  function saveGazeModel(): void {
    try {
      localStorage.setItem(gazeStorageKey, JSON.stringify(gazeModel));
    } catch {
      // Calibration is only lost for the next start.
    }
  }

  async function refreshGeometry(): Promise<typeof petGeometry> {
    if (!tauri) return null;
    geometryRequestedAt = performance.now();
    try {
      const before = petGeometry?.pet;
      petGeometry = await tauri.core.invoke<{ pet: ScreenRect; monitors: ScreenRect[] }>('pet_screen_geometry');
      const after = petGeometry.pet;
      const now = performance.now();
      if (before && !calibration && Math.hypot(after.x - before.x, after.y - before.y) > 40
        && now - lastPetPointerAt < 15_000) {
        dragSampleDueAt = now + 700;
      }
    } catch (error) {
      console.error('Failed to read the pet window position', error);
    }
    return petGeometry;
  }

  function petCenter(): ScreenPoint | null {
    const pet = petGeometry?.pet;
    return pet ? { x: pet.x + pet.width / 2, y: pet.y + pet.height / 2 } : null;
  }

  /** Twice a second: where is the owner looking? Staring at the pet for stareMs is "looking at it". */
  function handleGaze(features: GazeFeatures | null): void {
    const now = performance.now();
    if (features) lastGaze = { features, at: now };
    if (calibration) {
      if (calibration.collecting && features && calibration.target) {
        calibration.samples.push({ features, target: calibration.target });
      }
      return;
    }
    if (now - geometryRequestedAt > 1_000) void refreshGeometry();
    if (dragSampleDueAt !== null && now >= dragSampleDueAt && features) {
      const center = petCenter();
      if (center) {
        gazeModel.addClick(features, center);
        saveGazeModel();
      }
      dragSampleDueAt = null;
    }
    const point = features ? gazeModel.predict(features) : null;
    const rect = petGeometry?.pet;
    const looking = Boolean(point && rect && isLookingAt(point, rect, gazeModel.error));
    gazeOnPet = looking;
    if (looking) {
      lookingSince ??= now;
      lookMisses = 0;
      lastLookedAt = now;
    } else if (++lookMisses >= 2) {
      lookingSince = null;
      stareHandled = false;
    }
    if (lookingSince !== null && !stareHandled && now - lookingSince >= stareMs) {
      stareHandled = true;
      handleStare();
    }
    checkBossMode(now);
  }

  /** The owner stared at the bears for a few seconds. */
  function handleStare(): void {
    const now = performance.now();
    lastLookedAt = now;
    if (napLocked || ownerAway || ownerEyesShut || isHidden() || exitStartedAt !== null) return;
    if (unwatchedSlacking || noticing || isSlackingOff()) {
      // Caught slacking.
      unwatchedSlacking = false;
      noticeBeingWatched();
      return;
    }
    // Working: look back and smile (not while they eat, drink, switch or rub cheeks).
    if (activeIdle || idleExit || characterSwitch || entranceStartedAt !== null || restReminder) return;
    if (now - lastGreetAt < greetCooldownMs) return;
    greetStartedAt = now;
    lastGreetAt = now;
    scheduleMotion();
    publishPresence();
  }

  /** The owner smiles: the bears smile back (only if they are looking at the pet, once eye tracking is set up). */
  function handleOwnerSmiling(smiling: boolean): void {
    ownerSmiling = smiling;
    const now = performance.now();
    if (smiling) {
      const atThePet = !gazeModel.ready || now - lastLookedAt <= 1_500;
      if (atThePet && !napLocked && !activeIdle && !idleExit && !characterSwitch && !restReminder
        && entranceStartedAt === null && exitStartedAt === null && !isHidden()) {
        smileBack = true;
        if (greetStartedAt === null) greetStartedAt = now;
        scheduleMotion();
      }
    } else if (smileBack) {
      smileBack = false;
      // Relax: fade out over the last part of the greeting.
      if (greetStartedAt !== null) greetStartedAt = now - (greetMs - 350);
      scheduleMotion();
    }
    publishPresence();
  }

  function checkBossMode(now: number): void {
    if (!cameraTiming.bossMode || !gazeModel.ready || !cameraEnabled || unwatchedSlacking || ownerAway || ownerEyesShut || napLocked
      || isHidden() || exitStartedAt !== null || isManualInteractionActive() || calibration) return;
    // Not looked at for this long (once calibrated): slack off even while the owner types.
    if (now - lastLookedAt < cameraTiming.unwatchedSeconds * 1_000) return;
    unwatchedSlacking = true;
    startSlackingUnwatched(now, null);
    publishPresence();
  }

  /** 0 … 1 … 0 over greetMs while the bears smile back at the owner. */
  function greetAmount(now: number): number | undefined {
    if (greetStartedAt === null) return undefined;
    const elapsed = now - greetStartedAt;
    // Smiling back at a smiling owner: hold the smile until they stop.
    if (smileBack && !activeIdle && !idleExit) return Math.min(1, elapsed / 250);
    if (elapsed >= greetMs || activeIdle || idleExit) {
      greetStartedAt = null;
      return undefined;
    }
    return Math.min(1, elapsed / 250, (greetMs - elapsed) / 350);
  }

  function showCalibrationLabel(text: string | null): void {
    let label = document.querySelector<HTMLDivElement>('#gaze-calibration');
    if (!text) {
      label?.remove();
      return;
    }
    if (!label) {
      label = document.createElement('div');
      label.id = 'gaze-calibration';
      label.setAttribute('role', 'status');
      document.body.append(label);
    }
    label.textContent = text;
  }

  const wait = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms));

  /** Hop the pet around the screens; the owner looks at it at each spot. */
  async function runGazeCalibration(): Promise<void> {
    if (calibration) return;
    if (!tauri || !cameraPresence?.isRunning || cameraStatus.status !== 'watching') {
      gazeMessage = 'Turn on Camera Presence and wait until the camera is watching, then try again.';
      publishPresence();
      return;
    }
    const geometry = await refreshGeometry();
    if (!geometry || !geometry.monitors.length) {
      gazeMessage = 'Could not read the screen layout.';
      publishPresence();
      return;
    }
    const { core } = tauri;
    const home = { x: geometry.pet.x, y: geometry.pet.y };
    const { width, height } = geometry.pet;
    const targets = calibrationTargets(geometry.monitors);
    calibration = { step: 0, total: targets.length, collecting: false, target: null, samples: [] };
    gazeMessage = undefined;
    const current = calibration;
    try {
      for (let step = 0; step < targets.length; step++) {
        const target = targets[step]!;
        current.step = step;
        current.collecting = false;
        await core.invoke('move_pet_window', { x: target.x - width / 2, y: target.y - height / 2 });
        showCalibrationLabel(t('Look at me! {step}/{total}', { step: step + 1, total: targets.length }));
        publishPresence();
        await wait(calibrationSettleMs);
        // The system may have nudged the window (screen edges): use where it really is.
        await refreshGeometry();
        current.target = petCenter() ?? target;
        current.collecting = true;
        await wait(calibrationCollectMs);
      }
    } catch (error) {
      console.error('Gaze calibration failed', error);
    } finally {
      current.collecting = false;
      showCalibrationLabel(null);
      await core.invoke('move_pet_window', home).catch(console.error);
      void refreshGeometry();
    }
    const ok = gazeModel.setCalibration(current.samples);
    saveGazeModel();
    calibration = null;
    lastLookedAt = performance.now();
    gazeMessage = ok ? undefined : 'Calibration did not get enough good samples. Keep your face in view and try again.';
    publishPresence();
  }

  /** Someone is watching again: keep slacking for a few seconds (setting), then get caught. */
  function startNoticing(): void {
    lastLookedAt = performance.now();
    if (!napLocked && !isHidden() && exitStartedAt === null && cameraEnabled) {
      // Keep slacking for a moment before realising someone is watching.
      noticing = true;
      window.clearTimeout(caughtTimer);
      caughtTimer = window.setTimeout(noticeBeingWatched, cameraTiming.noticeSeconds * 1_000);
    } else if (!napLocked && !isHidden() && exitStartedAt === null) {
      wakeFromIdle();
    }
    publishPresence();
  }

  /** A click on the pet: the only thing that ends a locked nap. */
  function wakeByTouch(): void {
    cancelNoticing();
    unwatchedSlacking = false;
    lastLookedAt = performance.now();
    napLocked = false;
    ownerAway = false;
    cameraPresence?.markPresent();
    finishRestReminder(performance.now());
    wakeFromIdle(true);
    publishPresence();
  }

  /** The owner is eating or drinking on camera: play along for at least one full loop. */
  function handleOwnerSnack(activity: ActivitySighting): void {
    if (ownerAway || napLocked || activeVectorRuntime || isHidden() || exitStartedAt !== null) return;
    // A snack already playing finishes its full loop first; a new one starts if they are still at it.
    if (isManualInteractionActive()) return;
    triggerInteraction(snackActionFor(activity));
    publishPresence();
  }

  /** `simulate` (dev only) turns the behaviour on without opening a camera; drive it via `petPresence`. */
  function setCameraPresence(enabled: boolean, simulate = false): void {
    if (enabled === cameraEnabled) return;
    cameraEnabled = enabled;
    if (!enabled) {
      const camera = cameraPresence;
      cameraPresence = null;
      camera?.stop();
      cameraStatus = { status: 'off' };
      napLocked = false;
      ownerAsleep = false;
      ownerOnPhone = false;
      ownerEyesShut = false;
      unwatchedSlacking = false;
      gazeOnPet = false;
      ownerSmiling = false;
      smileBack = false;
      cameraDiagnostics = '';
      handleOwnerBack();
      cancelNoticing();
      publishPresence();
      return;
    }
    if (simulate) {
      cameraStatus = { status: 'watching' };
      publishPresence();
      return;
    }
    cameraPresence = new CameraPresence({
      onPresence: present => (present ? handleOwnerBack() : handleOwnerAway()),
      onActivity: handleOwnerSnack,
      onOwnerAsleep: handleOwnerAsleep,
      onOwnerEyesShut: handleOwnerEyesShut,
      onOwnerSmiling: handleOwnerSmiling,
      onOwnerOnPhone: handleOwnerOnPhone,
      onGaze: handleGaze,
      onDiagnostics: (summary) => {
        cameraDiagnostics = gazeModel.ready ? `${summary} · gaze ${gazeOnPet ? 'on pet' : 'elsewhere'}` : summary;
        publishPresence();
      },
      onStatus: (next, detail) => {
        cameraStatus = detail ? { status: next, detail } : { status: next };
        // Without a working camera, never leave the pet stuck in "away".
        if (next !== 'watching') handleOwnerBack();
        publishPresence();
      },
    });
    cameraPresence.setSuspended(isHidden());
    cameraPresence.setEyesShutAfter(cameraTiming.eyesClosedSeconds * 1_000);
    cameraPresence.setAsleepAfter(cameraTiming.dozeSeconds * 1_000);
    void cameraPresence.start();
  }

  function selectCharacter(next: Character): void {
    if (selectedCharacter === next) return;
    endEntrance();
    finishRestReminder(performance.now());
    wakeFromIdle(true);
    if (stopHeadRub()) scheduleMotion();
    if (stopCheekPinch(true)) scheduleMotion();
    finishKeyTap(false);
    canvas.classList.remove('head-rub-hover');
    selectedCharacter = next;
    clearKeyProjections();
    clearMouseClickEffects();
    render();
    if (characterSwitch || headphones.isTransitioning()) scheduleMotion();
  }

  function resizeCanvas(): void {
    // Resolve pending moves in the coordinate system in which they arrived.
    for (const gesture of [headRubGesture, cheekPinchGesture]) {
      if (!gesture) continue;
      updateGestureOffset(gesture);
      gesture.sample = undefined;
    }
    const box = canvas.getBoundingClientRect();
    mouseScaleX = scene.width / Math.max(1, canvas.clientWidth) * 0.18;
    mouseScaleY = scene.height / Math.max(1, canvas.clientHeight) * 0.18;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(box.width * scale));
    const height = Math.max(1, Math.round(box.height * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    if (frameBuffer) {
      if (frameBuffer.width !== width) frameBuffer.width = width;
      if (frameBuffer.height !== height) frameBuffer.height = height;
      // Assigning canvas width or height resets the display context state.
      displayContext.globalCompositeOperation = 'copy';
    }
    lastHoverCheckAt = -Infinity;
    render();
  }

  function needsPaw(motion: KeyMotion): boolean {
    return motion.holds > 0 || motion.completingTap || motion.progress > keyReleaseForMouse;
  }

  function mouseTarget(active: boolean, typing: boolean, seconds: number, immediate: boolean): HandTarget | null {
    if (!active && left.target !== 'mouse') {
      mouseSwing = 0;
      return null;
    }
    // Only on the first frame of switching to the mouse grip, match the current paw lift height, so the press-down of the transition arc doesn't slow progress.
    if (active && left.target !== 'mouse') mouseSwing = left.pose?.swing ?? 0;
    const duration = !active && typing ? keyPressSeconds : mouseReachSeconds;
    const step = immediate ? 1 : seconds / duration;
    mouseSwing = active ? Math.min(1, mouseSwing + step) : Math.max(0, mouseSwing - step);
    if (!mouseSwing) return null;

    const buttons = workstation.mouseButtons;
    return {
      id: 'mouse',
      pose: {
        aim: mouseGripPoint(mouse, workstation.devicesFacePet, buttons),
        swing: mouseSwing,
        pressDepth: Math.max(buttons.left, buttons.right, buttons.middle) * 0.25,
        mouseGrip: 1,
      },
    };
  }

  function keyTarget(side: Hand, motion: KeyMotion | null): HandTarget | null {
    const { devicesFacePet, keyboardLayout } = workstation;
    // The idle paw hovers steadily instead of bobbing with the other hand's key depth; while gripping the mouse, the right paw leans with the body onto the keyboard's back edge.
    const brace = side === 'right' && left.pose ? (left.pose.mouseGrip ?? 0) * left.pose.swing : 0;
    const hover = Math.max(0.78 * typingReady, 0.70 * brace);
    if (!motion) {
      if (!hover) return null;
      return { id: 'hover', pose: { aim: typingHover(side, typingOffset.x, brace), swing: hover, pressDepth: 0 } };
    }
    const depth = pressDepthAt(motion.progress);
    let aim: { x: number; y: number } = keyPoint(motion.key, depth, devicesFacePet, keyboardLayout);
    const swing = Math.min(1, motion.progress / contactProgress);
    // Make room for the other paw early when lifting, and line up with the keycap early when landing, so G and H pressed in quick succession don't collide.
    const travel = motion.holds > 0 || motion.completingTap ? hover : typingReady;
    if (swing < travel) {
      const home = typingHover(side, typingOffset.x, brace);
      const back = smoothStep(1 - swing / travel);
      aim = { x: mix(aim.x, home.x, back), y: mix(aim.y, home.y, back) };
    }
    return { id: motion.key, pose: { aim, swing: Math.max(swing, hover), pressDepth: depth } };
  }

  function updateTypingPose(
    leftKey: KeyMotion | null, rightKey: KeyMotion | null, mouseActive: boolean, seconds: number, immediate: boolean,
  ): boolean {
    const { devicesFacePet, keyboardLayout } = workstation;
    let homeShift = 0;
    if (!mouseActive && !headRubGesture && !cheekPinchGesture) {
      const now = performance.now();
      const activeZone: 'main' | 'side' | null =
        (rightKey && !isMainTypingKey(rightKey.key)) || (leftKey && !isMainTypingKey(leftKey.key)) ? 'side'
        : leftKey || rightKey ? 'main'
        : typingZoneUntil > now ? typingZone : null;
      // The main typing area and the secondary key area (arrows / editing block / numpad) each have a fixed sitting center, so one-handed or two-handed typing within an area no longer sways side to side.
      if (activeZone === 'main') {
        homeShift = typingShiftFor(keyboardLayout, devicesFacePet);
      } else if (activeZone === 'side') {
        homeShift = devicesFacePet ? -sideZoneShift : sideZoneShift;
      }
    }
    const goalX = homeShift * Math.min(1, typingReady * 2);
    const goalY = typingReady * 4.5;
    const gazePoint = gazeKey && keyPoint(gazeKey, 0, devicesFacePet, keyboardLayout);
    const lookX = gazePoint ? Math.max(-2, Math.min(20, (gazePoint.x - 170) / 15)) : 0;
    const gazeBlend = immediate ? 1 : 1 - Math.exp(-12 * seconds);
    typingGaze.x = approach(typingGaze.x, lookX, gazeBlend, 0.04);
    typingGaze.y = 2 * typingReady;
    const typingBlend = immediate ? 1 : 1 - Math.exp(-(motions.size ? 16 : 8) * seconds);
    typingOffset.x = approach(typingOffset.x, goalX, typingBlend, 0.05);
    typingOffset.y = approach(typingOffset.y, goalY, typingBlend, 0.05);
    return typingOffset.x !== goalX || typingOffset.y !== goalY || typingGaze.x !== lookX;
  }

  function updatePaws(seconds: number, immediate: boolean): boolean {
    const mouseHeld = hasHeldMouseButton();
    const mouseActive = mouseHeld || mouseIdleTimer !== undefined;
    for (const button of mouseButtonOrder) workstation.mouseButtons[button] = mouseButtons[button].progress;

    let leftKey: KeyMotion | null = null;
    let rightKey: KeyMotion | null = null;
    let activeKey: KeyPlacement | undefined;
    depths.clear();
    for (const [key, motion] of motions) {
      // Left and right follow the screen. While gripping or moving the mouse, the left paw stays on it and the right paw takes over the keys, so the mouse never moves by itself or becomes impossible to operate together.
      if (mouseActive || keyPosition(key, workstation.devicesFacePet).hand === 'right') {
        rightKey = motion;
      } else if (needsPaw(motion) || left.target === key) {
        leftKey = motion;
      }
      if (motion.holds > 0 || motion.completingTap) activeKey = key;
      const depth = pressDepthAt(motion.progress);
      if (depth > 0) depths.set(key, depth);
    }
    // On key release, keep the original facing to avoid flicking back to the left between consecutive key presses.
    if (activeKey || motions.size === 0) gazeKey = activeKey;

    const now = performance.now();
    const readyGoal = activeKey || (!mouseActive && hoverHoldUntil > now) ? 1 : 0;
    const rate = readyGoal ? hoverRate.raise : hoverRate.release;
    typingReady = approach(typingReady, readyGoal, immediate ? 1 : 1 - Math.exp(-rate * seconds), 0.008);

    // Update the body's lateral shift before computing both paw targets, removing the slight jitter from idle paw hover coordinates lagging one frame.
    const bodyMoving = updateTypingPose(leftKey, rightKey, mouseActive, seconds, immediate);
    let grip: HandTarget | null = null;
    if (leftKey) mouseSwing = 0;
    else grip = mouseTarget(mouseActive, !!rightKey, seconds, immediate);
    const mouseMoving = grip !== null && mouseSwing !== (mouseActive ? 1 : 0);
    // The right paw's support height depends on this frame's left paw mouse-grip progress, so update the left paw first.
    const leftMoving = updateHand(left, grip ?? keyTarget('left', leftKey), seconds);
    const rightMoving = updateHand(right, keyTarget('right', rightKey), seconds);
    return leftMoving || rightMoving || mouseMoving || bodyMoving || typingReady !== readyGoal;
  }

  function updateScene(seconds: number, immediate = false): boolean {
    const pawsMoving = updatePaws(seconds, immediate);
    updateGestureOffset(headRubGesture);
    updateGestureOffset(cheekPinchGesture);
    const rubX = headRubGesture?.offset.x ?? 0;
    const rubY = headRubGesture?.offset.y ?? 0;
    const rubAmount = headRubGesture ? 1 : 0;
    const rubBlend = immediate ? 1 : 1 - Math.exp(-(headRubGesture ? 24 : 16) * seconds);
    headRub.x = approach(headRub.x, rubX, rubBlend, 0.1);
    headRub.y = approach(headRub.y, rubY, rubBlend, 0.1);
    headRub.amount = approach(headRub.amount, rubAmount, rubBlend, 0.006);
    const headMoving = headRub.x !== rubX || headRub.y !== rubY || headRub.amount !== rubAmount;
    const pinchX = cheekPinchGesture?.offset.x ?? 0;
    const pinchY = cheekPinchGesture?.offset.y ?? 0;
    const pinchAmount = cheekPinchGesture ? 1 : 0;
    if (cheekPinchGesture) cheekPinch.returning = false;
    const pinchDragBlend = immediate ? 1 : 1 - Math.exp(-(cheekPinchGesture ? 24 : 20) * seconds);
    cheekPinch.x = approach(cheekPinch.x, pinchX, pinchDragBlend, 0.1);
    cheekPinch.y = approach(cheekPinch.y, pinchY, pinchDragBlend, 0.1);
    // On release, let the cheek rebound to frame 0 first, then smoothly return to the idle pose.
    const settledToRest = cheekPinchGesture !== null || Math.hypot(cheekPinch.x, cheekPinch.y) < 10;
    const pinchAmountBlend = immediate ? 1 : 1 - Math.exp(-(cheekPinchGesture ? 14 : 13) * seconds);
    if (settledToRest) cheekPinch.amount = approach(cheekPinch.amount, pinchAmount, pinchAmountBlend, 0.005);
    if (cheekPinch.amount === 0) cheekPinch.returning = false;
    const pinchMoving = cheekPinch.x !== pinchX || cheekPinch.y !== pinchY || cheekPinch.amount !== pinchAmount;
    render();
    return pawsMoving || headMoving || pinchMoving;
  }

  function updateKeyMotions(seconds: number): boolean {
    let keysMoving = false;
    // A single tap leaves time to lift the wrist; with several keys pressed together, use the shorter press duration so both paws can press fully at once.
    const pressSeconds = inputs.size > 1 ? chordPressSeconds : keyPressSeconds;
    const releaseSeconds = motions.size > 1 ? keyPressSeconds : keyReleaseSeconds;
    for (const [key, motion] of motions) {
      const held = motion.holds > 0 ? 1 : 0;
      // Even if released before the first frame, a short tap touches the keycap once before rebounding.
      if (motion.lifting) {
        // When re-pressing the same key, leave the key surface first, then land the second beat.
        motion.progress = Math.max(repeatLiftProgress, motion.progress - seconds / repeatLiftSeconds);
        motion.lifting = motion.progress > repeatLiftProgress;
      } else if (motion.completingTap || held) {
        // If a light tap has already been released, speed up the remaining landing motion to finish this beat before the next key.
        const speed = held ? 1 : 1 + 4 * motion.progress;
        motion.progress = Math.min(1, motion.progress + speed * seconds / pressSeconds);
        if (motion.progress === 1) motion.completingTap = false;
      } else {
        motion.progress = Math.max(0, motion.progress - seconds / releaseSeconds);
      }
      if (motion.progress === 0 && !motion.completingTap && !held) motions.delete(key);
      keysMoving ||= motion.completingTap || motion.progress !== held;
    }
    return keysMoving;
  }

  function animate(time: number): void {
    frameId = null;
    if (isHidden() && exitStartedAt === null && !pendingExit) {
      previousTime = 0;
      return;
    }
    if (adaptive && !cadence.due(time, lowPowerMode)) {
      scheduleMotion();
      return;
    }
    const seconds = previousTime === 0 ? 1 / 60 : Math.min((time - previousTime) / 1_000, 0.05);
    previousTime = time;
    const keysMoving = updateKeyMotions(seconds);
    let mouseButtonsMoving = false;
    for (const button of mouseButtonOrder) {
      const motion = mouseButtons[button];
      const held = motion.held ? 1 : 0;
      const target = motion.completingTap ? 1 : held;
      const speed = target > motion.progress ? 26 : 18;
      motion.progress += (target - motion.progress) * (1 - Math.exp(-speed * seconds));
      if (motion.completingTap && motion.progress >= 0.92) motion.completingTap = false;
      if (!motion.completingTap && Math.abs(held - motion.progress) < 0.005) motion.progress = held;
      mouseButtonsMoving ||= motion.completingTap || motion.progress !== held;
    }

    const handsMoving = updateScene(seconds);
    const idleEntering = !isHidden() && activeIdle !== null
      && time - activeIdle.startedAt < idleEnterDuration(activeIdle.kind);
    const interacting = keysMoving || mouseButtonsMoving || handsMoving || sweat !== null || greetStartedAt !== null
      || canvasProjections.length > 0 || mouseClickEffects.length > 0
      || Boolean(activeVectorRuntime?.controller.isAnimating);
    // Once exit has taken over, an interrupted switch or idle action must
    // not keep the animation loop running after the last exit frame.
    const exitElapsed = exitStartedAt !== null ? performance.now() - exitStartedAt : 0;
    if (exitStartedAt !== null && exitElapsed >= exitDuration && !exitConfirmed) {
      exitConfirmed = true;
      void tauri?.core.invoke('confirm_pet_exit').catch(console.error);
    }
    const moving = exitStartedAt !== null
      ? exitElapsed < exitDuration
      : pendingExit
        || (!isHidden() && (interacting || idleExit || idleEntering || pendingSleep || characterSwitch
          || vectorHandoff || entranceStartedAt !== null || headphones.isTransitioning()));
    if (moving) {
      // Only sleep on a known static pose. Any input can preempt this wait.
      const wait = holdUntil && holdUntil - performance.now();
      if (wait > 0 && frameId === null && !interacting) {
        previousTime = 0;
        heldFrameTimer = window.setTimeout(() => {
          heldFrameTimer = undefined;
          scheduleMotion();
        }, Math.ceil(wait));
      } else {
        scheduleMotion();
      }
    } else {
      previousTime = 0;
      if (exitStartedAt === null && !pendingExit && !isHidden()) {
        scheduleTypingIdle();
        if (!activeIdle && !idleExit && !pendingSleep && !headphones.isTransitioning()) {
          scheduleIdleTick(performance.now());
        }
      }
    }
  }

  function cancelMotion(): void {
    window.clearTimeout(heldFrameTimer);
    heldFrameTimer = undefined;
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    previousTime = 0;
  }

  function finishMotion(): void {
    cancelMotion();
    updateScene(0, true);
    const idleEntering = !isHidden() && activeIdle !== null
      && performance.now() - activeIdle.startedAt < idleEnterDuration(activeIdle.kind);
    if ((!isHidden() && (canvasProjections.length || mouseClickEffects.length || idleExit || idleEntering
      || pendingSleep || characterSwitch || vectorHandoff || entranceStartedAt !== null
      || headphones.isTransitioning() || activeVectorRuntime?.controller.isAnimating))
      || exitStartedAt !== null || pendingExit) {
      scheduleMotion();
    }
  }

  function scheduleMotion(): void {
    if (isHidden() && exitStartedAt === null && !pendingExit) return;
    if (heldFrameTimer !== undefined) cancelMotion();
    if (frameId === null) {
      if (previousTime === 0) cadence.reset();
      frameId = requestAnimationFrame(animate);
    }
  }

  function updateInput(motion: KeyMotion): void {
    status.textContent = t(motion.holds > 0 ? '{name} pressed {key}' : '{name} released {key}', {
      name: characterName(character), key: keyLabelText(motion.key),
    });
    scheduleMotion();
  }

  function clearTypingIdle(): void {
    window.clearTimeout(typingIdleTimer);
    typingIdleTimer = undefined;
    typingZone = null;
    typingZoneUntil = -Infinity;
    hoverHoldUntil = -Infinity;
  }

  function nextTypingIdleAt(now: number): number {
    let next = Infinity;
    for (const deadline of [typingZoneUntil, hoverHoldUntil]) {
      if (deadline > now && deadline < next) next = deadline;
    }
    return next;
  }

  function noteHandKey(key: KeyPlacement): void {
    const now = performance.now();
    const mouseBusy = mouseIdleTimer !== undefined || hasHeldMouseButton();
    if (!mouseBusy) {
      hoverHoldUntil = now + hoverHoldMs;
      typingZone = isMainTypingKey(key) ? 'main' : 'side';
      typingZoneUntil = now + typingIdleDelayMs;
    } else {
      hoverHoldUntil = -Infinity;
      typingZone = null;
      typingZoneUntil = -Infinity;
    }
    if (typingIdleTimer !== undefined) {
      window.clearTimeout(typingIdleTimer);
      typingIdleTimer = undefined;
    }
  }

  // Active frames already check the typing pose. Only wake a sleeping loop.
  function scheduleTypingIdle(): void {
    if (typingIdleTimer !== undefined) return;
    const now = performance.now();
    const next = nextTypingIdleAt(now);
    if (!Number.isFinite(next)) return;
    typingIdleTimer = window.setTimeout(() => {
      typingIdleTimer = undefined;
      scheduleMotion();
    }, Math.max(0, Math.ceil(next - now)));
  }

  function recordKeyPress(): void {
    const now = performance.now();
    if (now - lastKeyPressAt > rapidKeyGapMs) typingStartedAt = now;
    lastKeyPressAt = now;
    if (now - typingStartedAt <= sweatDelayMs) return;

    if (sweat) sweat.lastPressAt = now;
    else sweat = { startedAt: now, lastPressAt: now };
  }

  function hold(source: string, key: KeyPlacement, fromKeyboard = false): void {
    if (inputs.has(source)) return;
    cadence.input();
    if (fromKeyboard) recordKeyPress();
    const motion = motions.get(key) ?? { key, holds: 0, progress: 0, completingTap: false, lifting: false };
    inputs.set(source, motion);
    if (motion.holds++ > 0) {
      if (fromKeyboard) scheduleMotion();
      return;
    }
    // Once the mouse has stopped, a key press quickly retracts the mouse paw to resume two-handed typing; if the mouse is still being shaken in sync, keep the mouse grip.
    if (mouseIdleTimer !== undefined && !hasHeldMouseButton() && performance.now() - lastMouseMoveAt > activeMouseGraceMs) {
      resetPointer();
    }
    motion.lifting = motion.progress > repeatLiftProgress;
    motion.completingTap = true;
    noteHandKey(key);
    motions.delete(key);
    motions.set(key, motion);
    if (projectionEnabled && !fishingFrameVisible && !characterSwitch && entranceStartedAt === null) {
      if (frameBuffer && nativeFrameEnabled) {
        addCanvasKeyProjection(canvasProjections, key, runtimeHost.deviceTheme, workstation.devicesFacePet, workstation.keyboardLayout);
      } else {
        showKeyProjection(projectionLayer, key, runtimeHost.deviceTheme, workstation.devicesFacePet, workstation.keyboardLayout);
      }
    }
    updateInput(motion);
  }

  function release(source: string): void {
    const motion = inputs.get(source);
    if (!motion) return;
    inputs.delete(source);
    if (--motion.holds === 0) {
      noteHandKey(motion.key);
      updateInput(motion);
    }
  }

  function preserveBrowserShortcut(event: KeyboardEvent): boolean {
    return event.code === 'Tab' || event.code === 'Escape' || event.metaKey || event.ctrlKey || event.altKey;
  }

  window.addEventListener('keydown', (event) => {
    if (!inputEnabled || exitStartedAt !== null || pendingExit) return;
    recordActivity();
    if (isInteractionBlocked()) return;
    if (event.target instanceof Element && header.contains(event.target)
      && (event.code === 'Space' || event.code === 'Enter' || event.code.startsWith('Arrow'))) return;
    const key = keyForCode(event.code, workstation.keyboardLayout);
    if (!key) return;
    if (!preserveBrowserShortcut(event)) event.preventDefault();
    if (!event.repeat) hold(`key:${event.code}`, key, true);
  });

  window.addEventListener('keyup', (event) => {
    if (!inputEnabled || exitStartedAt !== null) return;
    recordActivity();
    const source = `key:${event.code}`;
    if (!inputs.has(source)) return;
    if (!preserveBrowserShortcut(event)) event.preventDefault();
    release(source);
  });

  function resetPointer(): void {
    pointer = null;
    window.clearTimeout(mouseIdleTimer);
    mouseIdleTimer = undefined;
  }

  function checkMouseIdle(): void {
    const remaining = mouseIdleAt - performance.now();
    if (remaining > 0) {
      mouseIdleTimer = window.setTimeout(checkMouseIdle, Math.ceil(remaining));
      return;
    }
    mouseIdleTimer = undefined;
    scheduleMotion();
  }

  function refreshMouseIdleTimer(): void {
    mouseIdleAt = performance.now() + mouseIdleDelayMs;
    if (mouseIdleTimer === undefined) mouseIdleTimer = window.setTimeout(checkMouseIdle, mouseIdleDelayMs);
  }

  function setMouseButton(button: MouseButton, down: boolean): void {
    const motion = mouseButtons[button];
    if (down) {
      if (headRubGesture || cheekPinchGesture) return;
      clearTypingIdle();
      refreshMouseIdleTimer();
      if (!motion.held) {
        cadence.input();
        motion.held = true;
        motion.completingTap = true;
        if (!fishingFrameVisible && !characterSwitch && entranceStartedAt === null && exitStartedAt === null) {
          addMouseClickEffect(mouseClickEffects, button, mouse, workstation.devicesFacePet, performance.now());
        }
        status.textContent = t('{name} clicked the mouse {button}', {
          name: characterName(character), button: t(mouseButtonLabels[button]),
        });
      }
      scheduleMotion();
      return;
    }
    if (!motion.held) return;
    motion.held = false;
    refreshMouseIdleTimer();
    scheduleMotion();
  }

  function moveMouse(deltaX: number, deltaY: number): void {
    if (headRubGesture || cheekPinchGesture) return;
    lastMouseMoveAt = performance.now();
    const wasIdle = mouseIdleTimer === undefined;
    const previousX = mouse.x;
    const previousY = mouse.y;
    if (wasIdle) clearTypingIdle();
    // Convert to relative desktop displacement, leaving a small range of motion for the mouse to the left of the keyboard; with reversed keyboard & mouse, the trajectory rotates 180 degrees too.
    const home = mouseHomeFor(workstation.keyboardLayout);
    const direction = workstation.devicesFacePet ? -1 : 1;
    const dx = direction * deltaX * mouseScaleX;
    const dy = direction * deltaY * mouseScaleY;
    mouse.x = Math.max(home.x - 10, Math.min(home.x + 10, mouse.x + dx));
    mouse.y = Math.max(home.y - 12, Math.min(home.y + 12, mouse.y + dy));
    refreshMouseIdleTimer();
    if (wasIdle || mouse.x !== previousX || mouse.y !== previousY) scheduleMotion();
  }

  window.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || !inputEnabled) return;
    const gesture = cheekPinchGesture?.pointerId === event.pointerId ? cheekPinchGesture
      : headRubGesture?.pointerId === event.pointerId ? headRubGesture : null;
    // Capture and activity have already been handled for this frame.
    // A release must still end the gesture even with a pending sample.
    if (gesture?.sample?.pending && frameId !== null && (event.buttons & 1)) {
      gesture.sample.clientX = event.clientX;
      gesture.sample.clientY = event.clientY;
      return;
    }
    recordActivity();
    if (isInteractionBlocked()) return;
    if (gesture) {
      if ((event.buttons & 1) === 0) {
        const stopped = gesture === cheekPinchGesture ? stopCheekPinch() : stopHeadRub();
        if (stopped) scheduleMotion();
        return;
      }
      if (!canvas.hasPointerCapture(event.pointerId)) canvas.setPointerCapture(event.pointerId);
      // Multiple pointer samples can arrive between two animation frames.
      // Keep the last coordinates without retaining the DOM event or its target.
      // The desktop canvas fills its window until resizeCanvas invalidates it.
      // A browser preview may have scrolled between animation frames.
      const sample = gesture.sample ??= {
        clientX: event.clientX, clientY: event.clientY, bounds: canvas.getBoundingClientRect(), pending: true,
      };
      if (!sample.pending && !petWindow) sample.bounds = canvas.getBoundingClientRect();
      sample.clientX = event.clientX;
      sample.clientY = event.clientY;
      sample.pending = true;
      // A settled pose can receive identical points, including at the drag limit.
      if (frameId === null && !updateGestureOffset(gesture)) return;
      scheduleMotion();
      return;
    }
    if (pendingKeyTap?.pointerId === event.pointerId) {
      if ((event.buttons & 1) === 0) {
        finishKeyTap(false);
      } else if (movedPastTap(event, pendingKeyTap.start)) {
        finishKeyTap(false);
        startPetDragging();
      }
      return;
    }
    if (vectorPointerGesture?.pointerId === event.pointerId && activeVectorRuntime) {
      const current = vectorPointerGesture;
      if ((event.buttons & 1) === 0) {
        finishVectorGesture(true);
        return;
      }
      if (!current.active && movedPastTap(event, current.clientStart)) {
        window.clearTimeout(current.holdTimer);
        const drag = actionRegistry.matchPointerGesture(current.area, 'drag');
        if (!drag) {
          finishVectorGesture(true);
          startPetDragging();
          return;
        }
        beginVectorGesture(current, drag);
      }
      const pt = scenePoint(event);
      const scale = activeVectorRuntime.modelScale(runtimeHost.memberId);
      if (current.active && activeVectorRuntime.controller.updatePointer({
        dx: (pt.x - current.start.x) / scale,
        dy: (pt.y - current.start.y) / scale,
      })) scheduleMotion();
      return;
    }
    if (!petWindow && event.target === canvas) {
      const hovered = scenePoint(event);
      const canHover = activeVectorRuntime
        ? actionRegistry.hasAnyPointerGesture() && Boolean(findHitRegionAt(ctx, hitRegions, {
            x: hovered.x * canvas.width / scene.width,
            y: hovered.y * canvas.height / scene.height,
          }))
        : actionRegistry.hasAnyPointerGesture() && (
            (Boolean(actionRegistry.matchPointerGesture('head', 'drag')) && isOnHead(hovered))
            || (Boolean(actionRegistry.matchPointerGesture('cheek', 'drag')) && isOnCheek(hovered))
          );
      canvas.classList.toggle('head-rub-hover', canHover);
    }
    if (nativeMouse) return;
    const next = { x: event.clientX, y: event.clientY };
    if (pointer && next.x === pointer.x && next.y === pointer.y) return;
    moveMouse(pointer ? next.x - pointer.x : 0, pointer ? next.y - pointer.y : 0);
    pointer = next;
  });

  document.documentElement.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'mouse') return;
    recordActivity();
    if (nativeMouse || !pointer) return;
    resetPointer();
    scheduleMotion();
  });

  function scenePoint(
    { clientX, clientY }: Pick<PointerEvent, 'clientX' | 'clientY'>, box = canvas.getBoundingClientRect(),
  ): MousePosition {
    return {
      x: (clientX - box.left) * scene.width / box.width,
      y: (clientY - box.top) * scene.height / box.height,
    };
  }

  function updateGestureOffset(gesture: HeadRubGesture | null): boolean {
    if (!gesture?.sample?.pending) return false;
    const sample = gesture.sample;
    sample.pending = false;
    const box = sample.bounds;
    const dx = (sample.clientX - box.left) * scene.width / box.width - gesture.start.x;
    const dy = (sample.clientY - box.top) * scene.height / box.height - gesture.start.y;
    // Keep the mouse movement direction and limit the neck swing once dragged out of the head.
    const scale = Math.max(1, Math.hypot(dx, dy) / headRubRadius);
    const x = dx / scale;
    const y = dy / scale;
    if (gesture.offset.x === x && gesture.offset.y === y) return false;
    gesture.offset.x = x;
    gesture.offset.y = y;
    return true;
  }

  function hitTestRegion(regionId: string, point: MousePosition): boolean {
    if (!hitRegions.length) return false;
    return hitTestRegionById(ctx, hitRegions, regionId, {
      x: point.x * canvas.width / scene.width,
      y: point.y * canvas.height / scene.height,
    });
  }

  function isOnHead(point: MousePosition): boolean {
    return hitTestRegion('head', point);
  }

  function isOnCheek(point: MousePosition): boolean {
    return hitTestRegion('cheek', point);
  }

  function stopHeadRub(): boolean {
    if (!headRubGesture) return false;
    const { pointerId } = headRubGesture;
    headRubGesture = null;
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    canvas.classList.remove('head-rubbing');
    status.textContent = '';
    return true;
  }

  function stopCheekPinch(immediate = false): boolean {
    const hadGesture = cheekPinchGesture !== null;
    if (cheekPinchGesture) {
      const { pointerId } = cheekPinchGesture;
      cheekPinchGesture = null;
      if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
      canvas.classList.remove('head-rubbing');
      if (status.textContent === t("Pinching {name}'s cheek", { name: characterName(character) })) status.textContent = '';
    }
    if (immediate) {
      const wasActive = cheekPinch.amount > 0;
      cheekPinch.x = 0;
      cheekPinch.y = 0;
      cheekPinch.amount = 0;
      cheekPinch.returning = false;
      if (wasActive || hadGesture) updateSceneLabel();
      return wasActive || hadGesture;
    }
    if (hadGesture) {
      cheekPinch.returning = true;
      updateSceneLabel();
    }
    return hadGesture;
  }

  function movedPastTap(event: MouseEvent, start: MousePosition): boolean {
    return Math.hypot(event.clientX - start.x, event.clientY - start.y) >= windowDragThreshold;
  }

  function beginVectorGesture(gesture: VectorGesture, action: ActionRegistration): void {
    if (gesture !== vectorPointerGesture || !activeVectorRuntime) return;
    const controller = activeVectorRuntime.controller;
    controller.stopTimeline();
    if (controller.startPointer(action) || controller.startTimeline(action, performance.now())) {
      gesture.active = action;
      canvas.classList.add('head-rubbing');
      scheduleMotion();
    }
  }

  function finishVectorGesture(cancelled: boolean, event?: PointerEvent): void {
    const gesture = vectorPointerGesture;
    if (!gesture || !activeVectorRuntime) return;
    window.clearTimeout(gesture.holdTimer);
    const controller = activeVectorRuntime.controller;
    const pressedAction = gesture.active;
    if (!cancelled && !pressedAction && event && !movedPastTap(event, gesture.clientStart)) {
      const click = actionRegistry.matchPointerGesture(gesture.area, 'click');
      if (click) {
        beginVectorGesture(gesture, click);
        if (controller.isPointerActive) render();
      }
    }
    vectorPointerGesture = null;
    if (canvas.hasPointerCapture(gesture.pointerId)) canvas.releasePointerCapture(gesture.pointerId);
    canvas.classList.remove('head-rubbing');
    if (cancelled) {
      controller.reset();
    } else if (controller.isPointerActive) {
      controller.releasePointer(performance.now());
    } else if (pressedAction && isTimelineBehavior(pressedAction.behavior) && pressedAction.behavior.loop) {
      controller.stopTimeline();
    }
    scheduleMotion();
  }

  function finishKeyTap(tapped: boolean): void {
    if (!pendingKeyTap) return;
    const { pointerId, key } = pendingKeyTap;
    pendingKeyTap = null;
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    if (tapped) {
      const source = `pointer:${pointerId}`;
      hold(source, key);
      release(source);
    }
  }

  if (!petWindow) canvas.addEventListener('pointerleave', () => canvas.classList.remove('head-rub-hover'));

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || (event.ctrlKey && navigator.platform.startsWith('Mac')) || exitStartedAt !== null || pendingExit) return;
    // Clicking the pet means looking at it: a free calibration sample for the eye tracker.
    const center = petCenter();
    if (lastGaze && center && performance.now() - lastGaze.at < 1_500 && !calibration) {
      gazeModel.addClick(lastGaze.features, center);
      saveGazeModel();
    }
    lastLookedAt = performance.now();
    lastPetPointerAt = performance.now();
    if ((napLocked || ownerAway || noticing || unwatchedSlacking) && inputEnabled && !isHidden()) {
      wakeByTouch();
      return;
    }
    if (!inputEnabled || isInteractionBlocked()) {
      if (event.isPrimary) startPetDragging();
      return;
    }
    const point = scenePoint(event);
    const key = fishingFrameVisible || characterSwitch || entranceStartedAt !== null
      ? undefined : keyAtPoint(point.x, point.y, workstation.devicesFacePet, workstation.keyboardLayout);
    if (!key) {
      if (activeVectorRuntime && event.isPrimary && event.pointerType === 'mouse' && actionRegistry.hasAnyPointerGesture()) {
        const hit = findHitRegionAt(ctx, hitRegions, {
          x: point.x * canvas.width / scene.width,
          y: point.y * canvas.height / scene.height,
        });
        if (hit && actionRegistry.hasPointerArea(hit.id)) {
          cadence.input();
          canvas.setPointerCapture(event.pointerId);
          const gesture: VectorGesture = {
            pointerId: event.pointerId, start: point, area: hit.id,
            clientStart: { x: event.clientX, y: event.clientY },
          };
          vectorPointerGesture = gesture;
          resetPointer();
          resetMouseButtons();
          clearMouseClickEffects(80);
          canvas.classList.remove('head-rub-hover');
          const hold = actionRegistry.matchPointerGesture(hit.id, 'hold');
          const drag = actionRegistry.matchPointerGesture(hit.id, 'drag');
          if (hold) {
            gesture.holdTimer = window.setTimeout(() => beginVectorGesture(gesture, hold), vectorHoldMs);
          } else if (drag && !actionRegistry.matchPointerGesture(hit.id, 'click')) {
            beginVectorGesture(gesture, drag);
          }
          return;
        }
      }
      const canPinch = !activeVectorRuntime && Boolean(actionRegistry.matchPointerGesture('cheek', 'drag'));
      const canRub = !activeVectorRuntime && Boolean(actionRegistry.matchPointerGesture('head', 'drag'));
      if (event.isPrimary && event.pointerType === 'mouse' && canPinch && !activeIdle && !idleExit && isOnCheek(point)) {
        cadence.input();
        canvas.setPointerCapture(event.pointerId);
        cheekPinchGesture = { pointerId: event.pointerId, start: point, offset: { x: 0, y: 0 } };
        cheekPinch.returning = false;
        resetPointer();
        resetMouseButtons();
        clearMouseClickEffects(80);
        canvas.classList.remove('head-rub-hover');
        canvas.classList.add('head-rubbing');
        status.textContent = t("Pinching {name}'s cheek", { name: characterName(character) });
        updateSceneLabel();
        scheduleMotion();
      } else if (event.isPrimary && event.pointerType === 'mouse' && canRub && isOnHead(point)) {
        cadence.input();
        canvas.setPointerCapture(event.pointerId);
        headRubGesture = { pointerId: event.pointerId, start: point, offset: { x: 0, y: 0 } };
        resetPointer();
        resetMouseButtons();
        clearMouseClickEffects(80);
        canvas.classList.remove('head-rub-hover');
        canvas.classList.add('head-rubbing');
        status.textContent = t("Rubbing {name}'s head", { name: characterName(character) });
        scheduleMotion();
      } else if (event.isPrimary) {
        resetMouseButtons();
        clearMouseClickEffects(80);
        startPetDragging();
      }
      return;
    }
    clearMouseClickEffects(80);
    canvas.setPointerCapture(event.pointerId);
    if (petWindow && event.isPrimary && event.pointerType === 'mouse') {
      pendingKeyTap = { pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, key };
    } else {
      hold(`pointer:${event.pointerId}`, key);
    }
  });
  const endPointer = (event: PointerEvent) => {
    if (vectorPointerGesture?.pointerId === event.pointerId) {
      finishVectorGesture(event.type !== 'pointerup', event);
    }
    if (cheekPinchGesture?.pointerId === event.pointerId && stopCheekPinch()) scheduleMotion();
    if (headRubGesture?.pointerId === event.pointerId && stopHeadRub()) scheduleMotion();
    if (pendingKeyTap?.pointerId === event.pointerId) {
      finishKeyTap(event.type === 'pointerup' && event.button === 0 && !movedPastTap(event, pendingKeyTap.start));
    }
    release(`pointer:${event.pointerId}`);
    if (!nativeMouse && event.pointerType === 'mouse') {
      // A pointer cancel doesn't always carry a specific button, so end the whole mouse-grip action.
      if (event.type === 'pointercancel') {
        resetPointer();
        resetMouseButtons();
        scheduleMotion();
        return;
      }
      const button = mouseButtonFromDom(event.button);
      if (button) setMouseButton(button, false);
    }
  };
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);
  window.addEventListener('pointerdown', (event) => {
    recordActivity();
    if (nativeMouse || event.pointerType !== 'mouse' || !inputEnabled || exitStartedAt !== null || isManualInteractionActive()) return;
    if (event.target instanceof Element && header.contains(event.target)) return;
    if (cheekPinchGesture || headRubGesture || pendingKeyTap || inputs.has(`pointer:${event.pointerId}`)) return;
    if (petWindow && event.button === 0 && event.target === canvas) return;
    const button = mouseButtonFromDom(event.button);
    if (!button) return;
    if (button === 'middle' && event.target === canvas) event.preventDefault();
    setMouseButton(button, true);
  });
  window.addEventListener('pointerup', recordActivity, true);
  window.addEventListener('wheel', recordActivity, { passive: true });
  canvas.addEventListener('lostpointercapture', (event) => {
    const isGesture = cheekPinchGesture?.pointerId === event.pointerId || headRubGesture?.pointerId === event.pointerId || pendingKeyTap?.pointerId === event.pointerId;
    if (!isGesture || (event.buttons & 1) === 0) endPointer(event);
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button !== 0) return;
    if (stopCheekPinch()) scheduleMotion();
    if (stopHeadRub()) scheduleMotion();
    if (pendingKeyTap) finishKeyTap(!movedPastTap(event, pendingKeyTap.start));
  });

  function clearInput(cancelGestures: boolean, resetNativeMouse: boolean): void {
    if (cancelGestures) finishVectorGesture(true);
    // On blur or when entering an exclusive action, clear the input sources so keys don't stay stuck in the pressed state.
    inputs.clear();
    motions.clear();
    typingStartedAt = -Infinity;
    lastKeyPressAt = -Infinity;
    sweat = null;
    clearTypingIdle();
    if (cancelGestures) {
      stopCheekPinch();
      stopHeadRub();
      finishKeyTap(false);
    }
    canvas.classList.remove('head-rub-hover');
    if (!nativeMouse || resetNativeMouse) {
      resetPointer();
      resetMouseButtons(true);
    }
  }

  function resetInput(cancelGestures = true, resetNativeMouse = false): void {
    clearInput(cancelGestures, resetNativeMouse);
    if (headRubGesture || cheekPinchGesture || cheekPinch.amount > 0) {
      scheduleMotion();
    } else {
      if (activeIdle === null) status.textContent = '';
      finishMotion();
    }
  }

  const activation: ActivationCoordinator = new ActivationCoordinator({
    isHidden: () => isHidden(),
    getCurrentRef: () => runtimeHost.ref,
    getCurrentPackId: () => runtimeHost.packId,
    async prepareRuntime(selection) {
      if (selection.packId === runtimeHost.packId) return null;
      if (selection.packId === BUILTIN_PACK_ID) {
        const builtinRt = createBuiltinPackRuntime();
        return builtinRt;
      }
      if (!tauri) throw new Error(t('Browser demo mode does not support loading external character packs'));
      const payload = await tauri.core.invoke<ValidatedPackPayload>('load_character_pack', {
        packId: selection.packId,
      });
      const vectorRt = createVectorPackRuntime(payload);
      try {
        trialDrawRuntime(vectorRt, selection.memberId);
      } catch (err) {
        vectorRt.dispose();
        throw err;
      }
      return vectorRt;
    },
    async commitSelection(selection, requestSeq): Promise<CharacterSelectionSnapshot> {
      if (!tauri) {
        return { selection, version: activation.version + 1 };
      }
      return tauri.core.invoke<CharacterSelectionSnapshot>('set_character_selection', { selection, requestSeq });
    },
    applyCommitted(selection, preparedRuntime, version) {
      endEntrance();
      finishRestReminder(performance.now());
      wakeFromIdle(true);
      finishVectorGesture(true);
      vectorIdle = undefined;
      vectorHandoff = null;
      if (stopHeadRub()) scheduleMotion();
      if (stopCheekPinch(true)) scheduleMotion();
      finishKeyTap(false);
      clearKeyProjections();
      clearMouseClickEffects();
      hitRegions = [];
      canvas.classList.remove('head-rub-hover', 'head-rubbing');

      if (preparedRuntime) {
        characterSwitch = null;
        idleExit = null;
        fishingFrameVisible = false;
        activeVectorRuntime?.controller.reset();
        runtimeHost.activateRuntime(preparedRuntime, selection.memberId);
        activeVectorRuntime = isVectorRuntime(preparedRuntime) ? preparedRuntime : null;
        actionRegistry.bind(runtimeHost.runtime, runtimeHost.memberId);
        headphones.resetToOff(true);
        const legacy = refToLegacyCharacter(selection);
        if (legacy) {
          character = legacy;
          selectedCharacter = legacy;
        }
        if (version === startupSelectionVersion && actionRegistry.planEntrance().animate && !isHidden()) {
          entranceStartedAt = performance.now();
          scheduleMotion();
        }
        updateSceneLabel();
        render();
        scheduleIdleTick(performance.now());
        return;
      }

      if (selection.packId === BUILTIN_PACK_ID) {
        const legacy = refToLegacyCharacter(selection);
        if (legacy) selectCharacter(legacy);
        return;
      }

      const from = runtimeHost.memberId;
      const plan = actionRegistry.planHandoff(from, selection.memberId);
      syncActiveMember(selection.memberId);
      if (plan.animate && plan.durationMs > 0) {
        vectorHandoff = { from, startedAt: performance.now(), duration: plan.durationMs };
        scheduleMotion();
      }
      updateSceneLabel();
      render();
      scheduleIdleTick(performance.now());
    },
    async fetchSnapshot() {
      const settings = await tauri!.core.invoke<PetSettings>('get_pet_settings');
      return {
        selection: settings.characterSelection ?? legacyCharacterToRef(settings.preferences.character),
        version: settings.selectionVersion ?? 0,
      };
    },
  }, startupSelectionVersion);

  window.addEventListener('blur', () => resetInput());
  if (petWindow) {
    void petWindow.listen<CharacterActivationRequest>('pet-activate-selection', ({ payload }) => {
      void activation.request(payload.selection, { requestSeq: payload.requestSeq }).catch(console.error);
    });
    void petWindow.listen<CharacterSelectionSnapshot>('pet-character-selection', ({ payload }) => {
      void activation.reconcileFromBroadcast(payload).catch(console.error);
    });
    void petWindow.listen<boolean>('pet-input-enabled', ({ payload }) => {
      if (inputEnabled === payload) return;
      inputEnabled = payload;
      resetInput(true, true);
      clearKeyProjections();
      clearMouseClickEffects();
    });
    void petWindow.listen<PetPreferences>('pet-preferences', ({ payload }) => {
      setBaseOpacity(payload.opacity);
      if (workstation.devicesFacePet !== payload.devicesFacePet) {
        workstation.devicesFacePet = payload.devicesFacePet;
        const home = mouseHomeFor(workstation.keyboardLayout);
        mouse.x = 2 * home.x - mouse.x;
        mouse.y = 2 * home.y - mouse.y;
        finishKeyTap(false);
        clearKeyProjections();
        clearMouseClickEffects();
        if (left.target === 'mouse') left.from = null;
        else updateHand(left, null, 0);
        updateHand(right, null, 0);
        clearTypingIdle();
        scheduleMotion();
      }
      if (isKeyboardLayout(payload.keyboardLayout)) {
        setKeyboardLayout(payload.keyboardLayout);
      }
      setProjectionEnabled(payload.keyProjection);
      applyAccessoryPreferences(payload);
      setRestPreferences(payload.restReminder);
      cameraTiming = normalizeCameraTiming(payload.cameraTiming);
      cameraPresence?.setEyesShutAfter(cameraTiming.eyesClosedSeconds * 1_000);
      cameraPresence?.setAsleepAfter(cameraTiming.dozeSeconds * 1_000);
      setCameraPresence(payload.cameraPresence === true);
      if (payload.language && setLanguage(payload.language)) applyLanguage();
    });
    void petWindow.listen<PassThroughCursor | null>('pet-pass-through-cursor', ({ payload }) => {
      passThroughCursor = payload;
      syncPassThroughHover(true);
    });
    void petWindow.listen<boolean>('pet-visible', ({ payload }) => {
      if (windowVisible === payload) return;
      windowVisible = payload;
      nativeReveal = false;
      syncVisibility();
    });
    if (adaptive) {
      // AppKit can expose the pet before WebKit delivers visibilitychange.
      // Bridge only that gap. An explicit hide always takes precedence.
      void petWindow.listen<boolean>('pet-exposed', ({ payload }) => {
        if (!windowVisible || !document.hidden || nativeReveal === payload) return;
        nativeReveal = payload;
        syncVisibility();
      });
    }
    void petWindow.listen<PetAction>('pet-input', ({ payload }) => {
      if (payload.kind === 'reset') {
        nativeMouse = false;
        if (!inputEnabled || exitStartedAt !== null || pendingExit) return;
        if (isHidden() || isInteractionBlocked()) clearInput(true, true);
        else resetInput(true, true);
        return;
      }
      if (!inputEnabled || isHidden() || exitStartedAt !== null || pendingExit) return;
      recordActivity();
      if (isInteractionBlocked()) return;
      if (payload.kind === 'mouse') {
        nativeMouse = true;
        moveMouse(payload.dx, payload.dy);
      } else if (payload.kind === 'mouseButton') {
        nativeMouse = true;
        setMouseButton(payload.button, payload.down);
      } else if (payload.kind === 'key' || payload.kind === 'backgroundKey') {
        const source = `background:${payload.code}`;
        if (!payload.down) {
          // Focus may have returned to the pet before release.
          release(source);
        } else if (payload.kind === 'backgroundKey' || !document.hasFocus()) {
          const key = keyForCode(payload.code, workstation.keyboardLayout);
          if (key) hold(source, key, true);
        }
      }
    });
    void petWindow.listen<string | { actionId: string; version: number }>('pet-interact', ({ payload }) => {
      if (typeof payload === 'string') {
        if (!activeVectorRuntime && isShortIdle(payload)) triggerInteraction(payload);
        return;
      }
      if (payload.version !== activation.version) return;
      if (activeVectorRuntime) {
        if (isHidden() || vectorPointerGesture || vectorHandoff || exitStartedAt !== null) return;
        const binding = actionRegistry.findMenuAction(payload.actionId);
        if (!binding) return;
        const now = performance.now();
        endEntrance(now);
        finishRestReminder(now);
        lastActivityAt = now;
        vectorIdle = undefined;
        startVectorAction(binding.action, now);
      } else if (isShortIdle(payload.actionId)) {
        triggerInteraction(payload.actionId);
      }
    });
    void petWindow.listen('pet-gaze-calibrate', () => {
      void runGazeCalibration();
    });
    void petWindow.listen('pet-exit', () => {
      if (exitStartedAt !== null || pendingExit) return;
      activation.beginExit();
      const now = performance.now();
      const exitPlan = actionRegistry.planExit();
      exitDuration = exitPlan.durationMs;
      pendingExit = true;
      vectorHandoff = null;
      activeVectorRuntime?.controller.reset();
      endEntrance(now);
      finishRestReminder(now);
      wakeFromIdle(true);
      idleExit = null;
      stopHeadRub();
      stopCheekPinch(true);
      resetInput(true, true);
      clearKeyProjections();
      clearMouseClickEffects();
      clearRestTimer();
      if (!exitPlan.animate) {
        pendingExit = false;
        headphones.resetToOff(true);
        exitStartedAt = now;
        cancelMotion();
        ctx.clearRect(0, 0, scene.width, scene.height);
        runtimeHost.releaseLayers(false);
        return;
      }
      if (!activeVectorRuntime && headphones.requestTakeOffFor({ kind: 'exit' }, now)) {
        windowVisible = true;
        syncPassThroughHover();
        updateSceneLabel();
        scheduleMotion();
        return;
      }
      beginExitAnimation(now);
    });
    window.addEventListener('focus', () => resetInput(false));
  }
  let hiddenLayerTimer: number | undefined;
  function syncVisibility(): void {
    cameraPresence?.setSuspended(isHidden());
    window.clearTimeout(hiddenLayerTimer);
    hiddenLayerTimer = undefined;
    if (isHidden()) {
      if (pendingExit || exitStartedAt !== null) return;
      cancelMotion();
      activeVectorRuntime?.controller.reset();
      vectorIdle = undefined;
      vectorHandoff = null;
      if (headphones.phase === 'puttingOn') {
        headphones.phase = 'wearing';
        headphones.progress = 1;
      } else if (headphones.phase === 'takingOff') {
        headphones.phase = 'off';
        headphones.progress = 0;
        headphones.pending = null;
      }
      if (restReminder) {
        const now = performance.now();
        beginIdleExit(now);
        idleExit = null;
        finishRestReminder(now);
      }
      clearRestTimer();
      window.clearTimeout(idleTimer);
      idleTimer = undefined;
      idleTimerAt = Infinity;
      window.clearTimeout(nativeFrameTimer);
      nativeFrameTimer = undefined;
      nativeFrameDirty = false;
      endEntrance();
      stopCheekPinch(true);
      resetInput(true, true);
      clearKeyProjections();
      clearMouseClickEffects();
      // WebKit may briefly occlude a window during a Space transition.
      // Drop scratch buffers immediately, but keep the released keyboard
      // warm through a short occlusion. Explicit hide always frees it.
      const transient = adaptive && windowVisible;
      runtimeHost.releaseLayers(transient);
      if (transient) hiddenLayerTimer = window.setTimeout(() => runtimeHost.releaseLayers(false), 3000);
      return;
    }
    armRestTimer(restDueAt);
    void activation.flushDeferredOnVisible().catch(console.error);
    // updateIdleScene paints an active idle animation itself.
    if (!activeIdle || exitStartedAt !== null) render();
    updateIdleScene();
    if (characterSwitch || vectorHandoff || idleExit || pendingSleep || exitStartedAt !== null || pendingExit || headphones.isTransitioning()) {
      scheduleMotion();
    }
  }
  document.addEventListener('visibilitychange', () => {
    const alreadyShown = nativeReveal && !document.hidden;
    nativeReveal = false;
    if (!alreadyShown) syncVisibility();
  });
  // A display change can change backing pixels without resizing the CSS box.
  function watchPixelRatio(): void {
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    query.addEventListener('change', () => {
      watchPixelRatio();
      resizeCanvas();
    }, { once: true });
  }
  if (adaptive) watchPixelRatio();
  if (startupSelection && restoreExternal) {
    const outcome = await activation.request(startupSelection, {
      skipCommit: true,
      incomingVersion: startupSelectionVersion,
    });
    if (outcome.status === 'failed') console.error(outcome.error);
  }
  new ResizeObserver(resizeCanvas).observe(canvas);
  window.addEventListener('resize', resizeCanvas);
  restartRestTimer(performance.now());
  updateSceneLabel();
  resizeCanvas();
  setCameraPresence(cameraPresenceWanted || (import.meta.env.DEV && cameraParam === 'sim'), cameraParam === 'sim');
  if (import.meta.env.DEV) {
    // Dev-only hook to try the camera behaviours without a camera, e.g. from the devtools console.
    Object.assign(window, {
      petPresence: {
        away: handleOwnerAway,
        back: handleOwnerBack,
        snack: (label = 'cup') => handleOwnerSnack({ kind: ['cup', 'bottle', 'wine glass'].includes(label) ? 'drinking' : 'eating', label }),
        touch: () => (napLocked || ownerAway || noticing) && wakeByTouch(),
        sleep: () => handleOwnerAsleep(true),
        phone: (on = true) => handleOwnerOnPhone(on),
        eyes: (shut = true) => handleOwnerEyesShut(shut),
        stare: () => handleStare(),
        smile: (on = true) => handleOwnerSmiling(on),
        boss: () => {
          // Pretend nobody looked at the bears for bossIdleMs (works without a calibrated tracker).
          unwatchedSlacking = true;
          startSlackingUnwatched(performance.now(), null);
          publishPresence();
        },
        wake: () => handleOwnerAsleep(false),
        state: () => ({ ownerAway, ownerEyesShut, napLocked, ownerAsleep, ownerOnPhone, noticing, idle: activeIdle?.kind ?? null, manual: Boolean(activeIdle?.manual), camera: cameraStatus.status }),
      },
    });
  }
  if (entranceStartedAt !== null || headphones.isTransitioning()) scheduleMotion();
  updateIdleScene();
}
