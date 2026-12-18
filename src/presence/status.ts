// The pet window owns the camera; the settings window only shows what it is doing.
// Both pages share an origin, so the status travels through localStorage (+ `storage` events).

import { t } from '../i18n';

export type CameraStatus = 'off' | 'starting' | 'watching' | 'unsupported' | 'denied' | 'error';

export interface GazeStatus {
  /** The eye tracker is calibrated and predicting. */
  ready: boolean;
  /** Calibration spots used. */
  targets: number;
  /** Typical error in logical pixels, from the fit. */
  error?: number;
  /** Progress while the pet hops around the screens. */
  calibrating?: { step: number; total: number };
  /** English message (dictionary key) about the last calibration attempt. */
  message?: string;
  /** The owner is looking at the pet right now. */
  onPet?: boolean;
}

export interface CameraStatusSnapshot {
  status: CameraStatus;
  detail?: string;
  /** Whether the owner is currently in view (only meaningful while watching). */
  present?: boolean;
  gaze?: GazeStatus;
  /** What the last camera frame showed (faces, hands, objects): English, for troubleshooting. */
  diagnostics?: string;
  /** What the pet is doing because of the camera, e.g. "napping until you click it". */
  mood?: string;
  at: number;
}

export const cameraStatusKey = 'yierbubu.cameraPresence.status';

export function publishCameraStatus(snapshot: Omit<CameraStatusSnapshot, 'at'>): void {
  try {
    localStorage.setItem(cameraStatusKey, JSON.stringify({ ...snapshot, at: Date.now() }));
  } catch {
    // Storage can be unavailable (private mode, quota); the status is only informational.
  }
}

export function readCameraStatus(): CameraStatusSnapshot | null {
  try {
    const raw = localStorage.getItem(cameraStatusKey);
    return raw ? JSON.parse(raw) as CameraStatusSnapshot : null;
  } catch {
    return null;
  }
}

/**
 * Text for the settings window, in its current language. The published `detail` / `mood` are
 * English (dictionary keys); unknown text, such as a raw browser error message, is shown as is.
 */
export function describeCameraStatus(snapshot: CameraStatusSnapshot | null): { text: string; error: boolean } {
  if (!snapshot) return { text: '', error: false };
  switch (snapshot.status) {
    case 'off':
      return { text: '', error: false };
    case 'starting':
      return { text: t('Starting the camera…'), error: false };
    case 'watching': {
      const where = t(snapshot.present === false ? 'You seem to be away.' : 'You are at your desk.');
      return { text: snapshot.mood ? t('{where} {mood}', { where, mood: t(snapshot.mood) }) : where, error: false };
    }
    case 'unsupported':
      return { text: t(snapshot.detail ?? 'The camera is not available here.'), error: true };
    case 'denied':
      return { text: t(snapshot.detail ?? 'Camera access was denied.'), error: true };
    case 'error':
      return { text: t(snapshot.detail ?? 'The camera stopped working.'), error: true };
  }
}
