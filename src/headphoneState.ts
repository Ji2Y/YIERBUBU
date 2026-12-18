import type { AirPodsMaxColor } from './accessories';
import type { IdleKind } from './idleActions';

export const HEADPHONE_PUT_ON_MS = 1_850;
export const HEADPHONE_TAKE_OFF_MS = 1_550;

export type HeadphonePhase = 'off' | 'puttingOn' | 'wearing' | 'takingOff';

export type PendingAfterTakeOff =
  | { readonly kind: 'idle'; readonly idleKind: IdleKind; readonly manual: boolean }
  | { readonly kind: 'restReminder' }
  | { readonly kind: 'characterSwitch' }
  | { readonly kind: 'exit' };

export type HeadphoneFrameState =
  | { readonly kind: 'wearing'; readonly color?: AirPodsMaxColor | null }
  | { readonly kind: 'transition'; readonly progress: number; readonly reverse: boolean; readonly color?: AirPodsMaxColor | null };

// Cheek rub, stretch, makeup and every long idle (slacking off, phone, napping) take the headphones off first;
// hot tea, bubble tea, cup noodles, drumstick, whistling and nose-picking play with them on.
export function actionRequiresHeadphonesOff(kind: IdleKind): boolean {
  return (
    kind === 'cheekRub'
    || kind === 'stretch'
    || kind === 'makeup'
    || kind === 'fishing'
    || kind === 'phone'
    || kind === 'sleep'
  );
}

export interface HeadphoneAdvanceResult {
  readonly readyAction: PendingAfterTakeOff | null;
  readonly changed: boolean;
}

export class HeadphoneController {
  desired = false;
  configuredColor: AirPodsMaxColor | null = null;
  phase: HeadphonePhase = 'off';
  progress = 0;
  private startedAt = 0;
  private startProgress = 0;
  pending: PendingAfterTakeOff | null = null;
  pausedForBlocker = false;

  // Initialised from saved settings at startup: if the entrance or another blocking state is running, the put-on animation plays once it ends.
  initFromPreference(
    enabled: boolean,
    now: number,
    blockedNow: boolean,
    configuredColor: AirPodsMaxColor | null = null,
  ): void {
    this.desired = enabled;
    this.configuredColor = configuredColor;
    this.pending = null;
    this.phase = 'off';
    this.progress = 0;
    this.startedAt = now;
    this.startProgress = 0;
    this.pausedForBlocker = enabled && blockedNow;
    if (enabled && !blockedNow) {
      this.startPutOn(now);
    }
  }

  setConfiguredColor(color: AirPodsMaxColor | null): void {
    this.configuredColor = color;
  }

  setDesired(enabled: boolean, now: number, blockedNow: boolean): void {
    this.desired = enabled;
    // A preference change must not consume an action waiting for the next frame.
    if (this.pending) {
      this.pausedForBlocker = enabled && this.pending.kind !== 'exit';
      return;
    }
    this.advance(now);
    if (enabled) {
      if (blockedNow) {
        this.pausedForBlocker = true;
        return;
      }
      this.pausedForBlocker = false;
      if (this.phase === 'off' || this.phase === 'takingOff') {
        this.startPutOn(now);
      }
    } else {
      this.pausedForBlocker = false;
      if (this.phase === 'wearing' || this.phase === 'puttingOn') {
        this.startTakeOff(now);
      }
    }
  }

  // Called just before an action that needs the headphones off:
  // returns true while they are worn or mid-transition, so the action waits until they are off;
  // returns false when they are fully off and the action can start at once.
  requestTakeOffFor(action: PendingAfterTakeOff, now: number): boolean {
    this.advance(now);
    if (this.phase === 'off' || (this.phase === 'puttingOn' && this.progress <= 0.001)) {
      this.phase = 'off';
      this.progress = 0;
      if (action.kind !== 'exit' && this.desired) {
        this.pausedForBlocker = true;
      }
      return false;
    }
    this.pending = action;
    this.pausedForBlocker = action.kind !== 'exit' && this.desired;
    if (this.phase !== 'takingOff') {
      this.startTakeOff(now);
    }
    return true;
  }

  // If keyboard/mouse activity resumes while an idle or random action is taking them off, the queued action is cancelled
  // and, if still enabled, the headphones smoothly go back on.
  cancelAutoPending(now: number): boolean {
    if (this.pending?.kind !== 'idle' || this.pending.manual) return false;
    this.cancelPendingIdle(now);
    return true;
  }

  // A new menu selection can also supersede a previous manual action.
  cancelPendingIdle(now: number): void {
    if (this.pending?.kind !== 'idle') return;
    // Only sample the transition once we know the pending action may be discarded.
    this.pending = null;
    this.advance(now);
    this.pausedForBlocker = false;
    if (this.desired) this.startPutOn(now);
  }

  // Called once the entrance, any headphones-off action, the rest reminder or a handover has finished.
  onBlockerFinished(now: number, stillBlocked: boolean): boolean {
    if (stillBlocked || this.pending || this.phase !== 'off') return false;
    if (this.desired && this.pausedForBlocker) {
      this.pausedForBlocker = false;
      this.startPutOn(now);
      return true;
    }
    return false;
  }

  // Resets the transition, e.g. when switching to an external vector character pack.
  resetToOff(keepDesired = true): void {
    if (!keepDesired) this.desired = false;
    this.phase = 'off';
    this.progress = 0;
    this.pending = null;
    this.pausedForBlocker = keepDesired && this.desired;
  }

  isTransitioning(): boolean {
    return this.phase === 'puttingOn' || this.phase === 'takingOff';
  }

  isVisiblyWorn(): boolean {
    return this.phase === 'wearing';
  }

  frameState(): HeadphoneFrameState | null {
    if (this.phase === 'wearing') return { kind: 'wearing', color: this.configuredColor };
    if (this.phase === 'puttingOn') {
      return { kind: 'transition', progress: this.progress, reverse: false, color: this.configuredColor };
    }
    if (this.phase === 'takingOff') {
      return { kind: 'transition', progress: this.progress, reverse: true, color: this.configuredColor };
    }
    return null;
  }

  advance(now: number): HeadphoneAdvanceResult {
    if (this.phase === 'puttingOn') {
      const span = Math.max(1, (1 - this.startProgress) * HEADPHONE_PUT_ON_MS);
      const t = Math.max(0, Math.min(1, (now - this.startedAt) / span));
      this.progress = this.startProgress + (1 - this.startProgress) * t;
      if (t >= 1) {
        this.progress = 1;
        this.phase = 'wearing';
        return { readyAction: null, changed: true };
      }
      return { readyAction: null, changed: false };
    }
    if (this.phase === 'takingOff') {
      const span = Math.max(1, this.startProgress * HEADPHONE_TAKE_OFF_MS);
      const t = Math.max(0, Math.min(1, (now - this.startedAt) / span));
      this.progress = this.startProgress * (1 - t);
      if (t >= 1) {
        this.progress = 0;
        this.phase = 'off';
        const readyAction = this.pending;
        this.pending = null;
        return { readyAction, changed: true };
      }
      return { readyAction: null, changed: false };
    }
    return { readyAction: null, changed: false };
  }

  private startPutOn(now: number): void {
    this.startProgress = this.progress;
    this.startedAt = now;
    this.phase = 'puttingOn';
  }

  private startTakeOff(now: number): void {
    this.startProgress = this.progress;
    this.startedAt = now;
    this.phase = 'takingOff';
  }
}
