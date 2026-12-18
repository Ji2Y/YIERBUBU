import type { AccessorySummary, AccessoryVariantSummary, LegacyCharacterName } from './characters/types';

export const BUILTIN_AIRPODS_MAX_ID = 'airpodsMax';

export type AirPodsMaxColor =
  | 'silver'
  | 'midnight'
  | 'starlight'
  | 'blue'
  | 'purple'
  | 'orange';

export interface AirPodsMaxColorSpec extends AccessoryVariantSummary {
  readonly id: AirPodsMaxColor;
  readonly label: string;
  readonly swatch: string;
}

// AirPods Max colours from Apple's site (classic silver + USB-C midnight / starlight / blue / purple / orange).
export const AIRPODS_MAX_COLORS: readonly AirPodsMaxColorSpec[] = Object.freeze([
  Object.freeze({ id: 'silver', label: 'Silver', swatch: '#eef1f6' }),
  Object.freeze({ id: 'midnight', label: 'Midnight', swatch: '#2b2e36' }),
  Object.freeze({ id: 'starlight', label: 'Starlight', swatch: '#ede4d4' }),
  Object.freeze({ id: 'blue', label: 'Blue', swatch: '#8faec9' }),
  Object.freeze({ id: 'purple', label: 'Purple', swatch: '#bfb0da' }),
  Object.freeze({ id: 'orange', label: 'Orange', swatch: '#ed9b6c' }),
]);

const AIRPODS_MAX_COLOR_SET = new Set<string>(AIRPODS_MAX_COLORS.map((c) => c.id));

export function isAirPodsMaxColor(value: string | null | undefined): value is AirPodsMaxColor {
  return typeof value === 'string' && AIRPODS_MAX_COLOR_SET.has(value);
}

export function defaultAirPodsMaxColorFor(character: LegacyCharacterName): AirPodsMaxColor {
  return character === '布布' ? 'midnight' : 'silver';
}

export function resolveAirPodsMaxColor(
  character: LegacyCharacterName,
  configuredColor?: string | null,
): AirPodsMaxColor {
  return isAirPodsMaxColor(configuredColor) ? configuredColor : defaultAirPodsMaxColorFor(character);
}

export const AIRPODS_MAX_MODELS = Object.freeze([
  Object.freeze({ id: BUILTIN_AIRPODS_MAX_ID, label: 'AirPods Max' }),
]);

export function builtinAccessoriesFor(character: LegacyCharacterName): readonly AccessorySummary[] {
  return Object.freeze([
    Object.freeze({
      id: BUILTIN_AIRPODS_MAX_ID,
      label: 'Wear Headphones',
      defaultModel: BUILTIN_AIRPODS_MAX_ID,
      models: AIRPODS_MAX_MODELS,
      defaultVariant: defaultAirPodsMaxColorFor(character),
      variants: AIRPODS_MAX_COLORS,
    }),
  ]);
}

export interface SavedAccessoryState {
  readonly enabled: boolean;
  readonly model?: string | null;
  readonly variant?: string | null;
}

export function accessoryStorageKey(packId: string, memberId: string, accessoryId: string): string {
  return packId === 'builtin' || packId === 'builtin.yierbubu'
    ? `builtin:${accessoryId}`
    : `${packId}:${memberId}:${accessoryId}`;
}
