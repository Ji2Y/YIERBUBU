import type { Language } from './i18n';
import type { SavedAccessoryState } from './accessories';
import type { Character } from './bearScene';
import type { CharacterRef, PackSummary } from './characters/types';
import type { VectorPackData } from './characters/vector/schema';
import type { KeyboardLayout } from './keyboard';

interface PetWindow {
  listen<T>(event: string, callback: (event: { payload: T }) => void): Promise<() => void>;
}

export type UpdateMode = 'manual' | 'auto';

export interface RestReminderPreferences {
  enabled: boolean;
  minutes: number;
  condition: 'noFishing' | 'interval';
}

/** How quickly the bears react to the camera, in seconds (Settings → Camera Presence). */
export interface CameraTiming {
  /** At the desk but not typing → start slacking. */
  idleSeconds: number;
  /** Not looked at (eye tracking) → slack even while the owner types. */
  unwatchedSeconds: number;
  /** Boss mode is opt-in: off, typing is always copied. */
  bossMode: boolean;
  /** Eyes closed or covered → start slacking. */
  eyesClosedSeconds: number;
  /** Eyes closed this long (no typing for a minute) → the owner dozed off, the bears nap too. */
  dozeSeconds: number;
  /** Back / looking again → caught after this long. */
  noticeSeconds: number;
}

export const defaultCameraTiming: Readonly<CameraTiming> = {
  idleSeconds: 60,
  unwatchedSeconds: 120,
  bossMode: false,
  eyesClosedSeconds: 3,
  dozeSeconds: 20,
  noticeSeconds: 3,
};

/** Allowed range per timing; the same limits are enforced by the desktop settings file. */
export const cameraTimingLimits: Readonly<Record<Exclude<keyof CameraTiming, 'bossMode'>, readonly [number, number]>> = {
  idleSeconds: [5, 3600],
  unwatchedSeconds: [10, 3600],
  eyesClosedSeconds: [1, 60],
  dozeSeconds: [5, 600],
  noticeSeconds: [0, 60],
};

export function normalizeCameraTiming(value: Partial<CameraTiming> | undefined | null): CameraTiming {
  const result = { ...defaultCameraTiming };
  if (typeof value?.bossMode === 'boolean') result.bossMode = value.bossMode;
  for (const key of Object.keys(cameraTimingLimits) as (keyof typeof cameraTimingLimits)[]) {
    const raw = value?.[key];
    const [min, max] = cameraTimingLimits[key];
    if (typeof raw === 'number' && Number.isInteger(raw) && raw >= min && raw <= max) result[key] = raw;
  }
  return result;
}

export const defaultRestReminder: Readonly<RestReminderPreferences> = {
  enabled: false,
  minutes: 30,
  condition: 'noFishing',
};

export interface PetPreferences {
  character: Character;
  scale: number;
  opacity: number;
  alwaysOnTop: boolean;
  keyProjection: boolean;
  headphones?: boolean;
  accessories?: Readonly<Record<string, SavedAccessoryState>>;
  devicesFacePet: boolean;
  keyboardLayout: KeyboardLayout;
  updateMode: UpdateMode;
  restReminder: RestReminderPreferences;
  /** Watch the webcam for the owner (away → slack off / nap, eating / drinking → snack along). */
  cameraPresence?: boolean;
  /** Missing in settings saved by older versions (defaults). */
  cameraTiming?: CameraTiming;
  /** UI language; missing in settings saved by older versions (English). */
  language?: Language;
}

export interface AccessoryPreferenceChange {
  accessoryId: string;
  enabled: boolean;
  model?: string;
  variant?: string;
}

export type PreferenceChange =
  | {
      [Name in keyof PetPreferences]: { kind: Name; value: PetPreferences[Name] };
    }[keyof PetPreferences]
  | { kind: 'accessory'; value: AccessoryPreferenceChange }
  | { kind: 'overFullscreen'; value: boolean };

export interface AutostartState {
  enabled: boolean;
  gameMode?: boolean;
}

export interface PassThroughCursor {
  x: number;
  y: number;
}

export type CharacterSelection = CharacterRef;

export interface CharacterSelectionSnapshot {
  requestSeq?: number;
  selection: CharacterSelection;
  version: number;
}

export interface CharacterActivationRequest {
  selection: CharacterSelection;
  requestSeq: number;
}

export interface CharacterActivationResponse {
  status: 'requested' | 'deferred';
  selection: CharacterSelection;
  requestSeq: number;
}

export interface PackValidationIssue {
  code: string;
  field: string;
  message: string;
}

export interface PackError {
  code: string;
  field: string;
  message: string;
  issues?: PackValidationIssue[];
}

export interface ValidatedPackPayload extends VectorPackData {
  summary: PackSummary;
  license?: string;
}

export interface PetSettings {
  appVersion: string;
  preferences: PetPreferences;
  characterSelection?: CharacterSelection;
  selectionVersion?: number;
  selectionFallbackReason?: string;
  inputEnabled: boolean;
  autostart: boolean;
  autostartGameMode?: boolean;
  passThroughCursor?: PassThroughCursor | null;
  gameMode?: boolean;
  macosInput?: MacosInputStatus;
  lowPowerMode?: boolean;
  overFullscreen?: boolean;
  linuxInput?: LinuxInputStatus;
}

export type ManualCheckResult =
  | { status: 'upToDate' }
  | { status: 'available'; version: string }
  | { status: 'failed'; message: string };

export type UpdatePhase = 'available' | 'downloading' | 'installing' | 'error';

export interface UpdatePromptState {
  currentVersion: string;
  version: string;
  notes: string;
  allowIgnoreVersion: boolean;
  phase: UpdatePhase;
  downloaded: number;
  total: number | null;
  error: string | null;
}

export type MacosInputStatus = 'running' | 'paused' | 'needsPermission' | 'unavailable' | 'unsupported';
export type LinuxInputStatus = 'running' | 'wayland' | 'unavailable';

declare global {
  interface Window {
    __TAURI__?: {
      window: { getCurrentWindow(): PetWindow };
      core: { invoke<T>(command: string, args?: Record<string, unknown> | ArrayBuffer): Promise<T> };
    };
  }
}

export const tauri = window.__TAURI__;

export function formatVersion(version: string): string {
  const trimmed = version.trim();
  return trimmed.startsWith('v') || trimmed.startsWith('V') ? trimmed : `v${trimmed}`;
}
