import type { ActionRegistration, Handoff } from '../types';
import { BUILTIN_MEMBER_BUBU, BUILTIN_MEMBER_YIER } from './catalog';

// Pure timing constants matching the builtin Canvas animations (DOM-free so
// settings, menus, and Node tests can inspect builtin capabilities cleanly).
export const BUILTIN_TIMINGS = Object.freeze({
  entranceMs: 3_000,
  exitMs: 2_700,
  handoffMs: 4_720,
  idleDelayMs: 2 * 60_000,
  deepSleepIdleMs: 8 * 60_000,
  shortIdleMinMs: 25_000,
  shortIdleTriggerChance: 0.35,
  shortIdleCooldownMs: 3 * 60_000,
  teaDurationMs: 1_250 + 5_350,
  bobaDurationMs: 1_150 + 1_080 * 5,
  noodleDurationMs: 7_800,
  drumstickDurationMs: 7_200,
  cheekRubDurationMs: 740 + 840 * 3,
  stretchDurationMs: 5_160,
  whistleDurationMs: 5_200,
  makeupDurationMs: 3_560,
  nosePickDurationMs: 3_760,
});

const randomTrigger = (weight: number) =>
  Object.freeze({
    type: 'random' as const,
    intervalMs: BUILTIN_TIMINGS.shortIdleMinMs,
    chance: BUILTIN_TIMINGS.shortIdleTriggerChance,
    weight,
    cooldownMs: BUILTIN_TIMINGS.shortIdleCooldownMs,
  });

const BUILTIN_SHARED_ACTIONS: readonly ActionRegistration[] = Object.freeze([
  Object.freeze({
    id: 'cheekPinch',
    label: 'Cheek Pinch',
    triggers: Object.freeze([Object.freeze({ type: 'pointer' as const, area: 'cheek', gesture: 'drag' as const })]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'cheekPinch' }),
  }),
  Object.freeze({
    id: 'headRub',
    label: 'Head Rub',
    triggers: Object.freeze([Object.freeze({ type: 'pointer' as const, area: 'head', gesture: 'drag' as const })]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'headRub' }),
  }),
  Object.freeze({
    id: 'tea',
    label: 'Drink Hot Tea',
    triggers: Object.freeze([
      Object.freeze({ type: 'menu' as const, label: 'Drink Hot Tea' }),
      randomTrigger(2),
    ]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'tea', durationMs: BUILTIN_TIMINGS.teaDurationMs }),
  }),
  Object.freeze({
    id: 'boba',
    label: 'Drink Bubble Tea',
    triggers: Object.freeze([
      Object.freeze({ type: 'menu' as const, label: 'Drink Bubble Tea' }),
      randomTrigger(2),
    ]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'boba', durationMs: BUILTIN_TIMINGS.bobaDurationMs }),
  }),
  Object.freeze({
    id: 'noodle',
    label: 'Eat Cup Noodles',
    triggers: Object.freeze([Object.freeze({ type: 'menu' as const, label: 'Eat Cup Noodles' })]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'noodle', durationMs: BUILTIN_TIMINGS.noodleDurationMs }),
  }),
  Object.freeze({
    id: 'drumstick',
    label: 'Eat Drumstick',
    triggers: Object.freeze([Object.freeze({ type: 'menu' as const, label: 'Eat Drumstick' })]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'drumstick', durationMs: BUILTIN_TIMINGS.drumstickDurationMs }),
  }),
  Object.freeze({
    id: 'cheekRub',
    label: 'Cheek Rub',
    triggers: Object.freeze([
      Object.freeze({ type: 'menu' as const, label: 'Cheek Rub' }),
      randomTrigger(2),
      Object.freeze({ type: 'restReminder' as const, phase: 'start' as const }),
    ]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'cheekRub', durationMs: BUILTIN_TIMINGS.cheekRubDurationMs }),
  }),
  Object.freeze({
    id: 'stretch',
    label: 'Stretch',
    triggers: Object.freeze([
      Object.freeze({ type: 'menu' as const, label: 'Stretch' }),
      randomTrigger(2),
      Object.freeze({ type: 'restReminder' as const, phase: 'acknowledge' as const }),
    ]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'stretch', durationMs: BUILTIN_TIMINGS.stretchDurationMs }),
  }),
  Object.freeze({
    id: 'whistle',
    label: 'Whistle',
    triggers: Object.freeze([
      Object.freeze({ type: 'menu' as const, label: 'Whistle' }),
      randomTrigger(1),
    ]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'whistle', durationMs: BUILTIN_TIMINGS.whistleDurationMs }),
  }),
  Object.freeze({
    id: 'fishing',
    label: 'Slack Off',
    triggers: Object.freeze([Object.freeze({ type: 'idle' as const, afterMs: BUILTIN_TIMINGS.idleDelayMs, priority: 1, loop: true })]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'fishing' }),
  }),
  Object.freeze({
    id: 'phone',
    label: 'Sneak Phone',
    triggers: Object.freeze([Object.freeze({ type: 'idle' as const, afterMs: BUILTIN_TIMINGS.idleDelayMs, priority: 1, loop: true })]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'phone' }),
  }),
  Object.freeze({
    id: 'sleep',
    label: 'Doze Off',
    triggers: Object.freeze([Object.freeze({ type: 'idle' as const, afterMs: BUILTIN_TIMINGS.deepSleepIdleMs, priority: 2, loop: true })]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'sleep' }),
  }),
  Object.freeze({
    id: 'entrance',
    label: 'Pop Up',
    triggers: Object.freeze([Object.freeze({ type: 'entrance' as const })]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'entrance', durationMs: BUILTIN_TIMINGS.entranceMs }),
  }),
  Object.freeze({
    id: 'exit',
    label: 'Kick Off Desk to Clock Out',
    triggers: Object.freeze([Object.freeze({ type: 'exit' as const })]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'exit', durationMs: BUILTIN_TIMINGS.exitMs }),
  }),
]);

export const BUILTIN_YIER_ACTIONS: readonly ActionRegistration[] = Object.freeze([
  ...BUILTIN_SHARED_ACTIONS,
  Object.freeze({
    id: 'makeup',
    label: 'Touch Up Makeup',
    triggers: Object.freeze([
      Object.freeze({ type: 'menu' as const, label: 'Touch Up Makeup' }),
      randomTrigger(2),
    ]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'makeup', durationMs: BUILTIN_TIMINGS.makeupDurationMs }),
  }),
]);

export const BUILTIN_BUBU_ACTIONS: readonly ActionRegistration[] = Object.freeze([
  ...BUILTIN_SHARED_ACTIONS,
  Object.freeze({
    id: 'nosePick',
    label: 'Pick Nose',
    triggers: Object.freeze([
      Object.freeze({ type: 'menu' as const, label: 'Pick Nose' }),
      randomTrigger(2),
    ]),
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'nosePick', durationMs: BUILTIN_TIMINGS.nosePickDurationMs }),
  }),
]);

export const BUILTIN_HANDOFFS: readonly Handoff[] = Object.freeze([
  Object.freeze({
    from: BUILTIN_MEMBER_YIER,
    to: BUILTIN_MEMBER_BUBU,
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'characterSwitch', durationMs: BUILTIN_TIMINGS.handoffMs }),
  }),
  Object.freeze({
    from: BUILTIN_MEMBER_BUBU,
    to: BUILTIN_MEMBER_YIER,
    behavior: Object.freeze({ kind: 'builtin' as const, handler: 'characterSwitch', durationMs: BUILTIN_TIMINGS.handoffMs }),
  }),
]);
