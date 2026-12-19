// Simplified Chinese UI text, keyed by the exact English passed to t().
// Split by area so that the dictionaries can be edited independently.
import { common } from './zh/common';
import { scene } from './zh/scene';
import { ui } from './zh/ui';

export const zh: Readonly<Record<string, string>> = { ...common, ...scene, ...ui };
