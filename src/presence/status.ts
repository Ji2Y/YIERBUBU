// The pet window owns the camera; the settings window only shows what it is doing.
// Both pages share an origin, so the status travels through localStorage (+ `storage` events).

export type CameraStatus = 'off' | 'starting' | 'watching' | 'unsupported' | 'denied' | 'error';

export interface CameraStatusSnapshot {
  status: CameraStatus;
  detail?: string;
  /** Whether the owner is currently in view (only meaningful while watching). */
  present?: boolean;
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

export function describeCameraStatus(snapshot: CameraStatusSnapshot | null): { text: string; error: boolean } {
  if (!snapshot) return { text: '', error: false };
  switch (snapshot.status) {
    case 'off':
      return { text: '', error: false };
    case 'starting':
      return { text: 'Starting the camera…', error: false };
    case 'watching': {
      const where = snapshot.present === false ? 'You seem to be away.' : 'You are at your desk.';
      return { text: snapshot.mood ? `${where} ${snapshot.mood}` : where, error: false };
    }
    case 'unsupported':
      return { text: snapshot.detail ?? 'The camera is not available here.', error: true };
    case 'denied':
      return { text: snapshot.detail ?? 'Camera access was denied.', error: true };
    case 'error':
      return { text: snapshot.detail ?? 'The camera stopped working.', error: true };
  }
}
