// UI language switching (English / 简体中文).
//
// English text doubles as the lookup key: write `t('Hide Pet')` or
// `t('{name} is dozing off', { name })`, and add the Chinese for that exact English to one of
// the dictionaries in ./i18n/zh. Missing entries simply stay English.
//
// Static HTML is translated by `translatePage()`, which remembers each node's original English
// so it can switch back and forth.

import { zh } from './i18n/zh';

export type Language = 'en' | 'zh';

export const languageStorageKey = 'yierbubu.language';

export function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'zh';
}

/** The system / browser language: Chinese if the user prefers any Chinese locale, otherwise English. */
export function systemLanguage(): Language {
  const preferred = typeof navigator === 'undefined' ? [] : (navigator.languages?.length ? navigator.languages : [navigator.language]);
  return preferred.some(tag => /^zh\b/i.test(tag ?? '')) ? 'zh' : 'en';
}

function readStoredLanguage(): Language {
  try {
    const stored = localStorage.getItem(languageStorageKey);
    return isLanguage(stored) ? stored : systemLanguage();
  } catch {
    return systemLanguage();
  }
}

let current: Language = readStoredLanguage();
const listeners = new Set<(language: Language) => void>();

function applyDocumentLanguage(): void {
  if (typeof document !== 'undefined') document.documentElement.lang = current === 'zh' ? 'zh-CN' : 'en';
}
applyDocumentLanguage();

export function getLanguage(): Language {
  return current;
}

/** Switch language. Returns true when it actually changed. */
export function setLanguage(next: Language): boolean {
  if (!isLanguage(next) || next === current) return false;
  current = next;
  try {
    localStorage.setItem(languageStorageKey, next);
  } catch {
    // The setting itself lives in the desktop settings file; this cache only avoids a flash.
  }
  applyDocumentLanguage();
  for (const listener of listeners) listener(next);
  return true;
}

export function onLanguageChange(listener: (language: Language) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Translate English UI text into the current language, filling `{name}` placeholders. */
export function t(english: string, vars?: Readonly<Record<string, string | number>>): string {
  const text = current === 'zh' ? (zh[english] ?? english) : english;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}

const translatedAttributes = ['title', 'aria-label', 'placeholder', 'alt'] as const;
// Original English per text node / attribute, and the value we last wrote, so that text the
// page's own code changed in the meantime is treated as new English rather than overwritten.
const textOriginals = new WeakMap<Text, { english: string; applied: string }>();
const attributeOriginals = new WeakMap<Element, Map<string, { english: string; applied: string }>>();
let titleOriginal: { english: string; applied: string } | null = null;

function translateValue(value: string, memory: { english: string; applied: string } | undefined): { english: string; applied: string } {
  const english = memory && memory.applied === value ? memory.english : value;
  const trimmed = english.trim();
  if (!trimmed) return { english, applied: value };
  const translated = t(trimmed);
  // Keep surrounding whitespace so inline layout does not shift.
  const applied = translated === trimmed ? english : english.replace(trimmed, translated);
  return { english, applied };
}

/** Translate the static text and common attributes of a page (or subtree) in place. */
export function translatePage(root: ParentNode = document): void {
  if (root === document) {
    const next = translateValue(document.title, titleOriginal ?? undefined);
    titleOriginal = next;
    if (document.title !== next.applied) document.title = next.applied;
  }
  const base = root === document ? document.body : root;
  if (!base) return;
  const walker = document.createTreeWalker(base, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node: Node | null = walker.currentNode; node; node = walker.nextNode()) {
    if (node instanceof Text) {
      const parent = node.parentElement;
      if (!parent || parent.closest('script, style, [data-no-i18n]')) continue;
      const next = translateValue(node.data, textOriginals.get(node));
      textOriginals.set(node, next);
      if (node.data !== next.applied) node.data = next.applied;
    } else if (node instanceof Element) {
      if (node.closest('[data-no-i18n]')) continue;
      for (const name of translatedAttributes) {
        const value = node.getAttribute(name);
        if (value === null) continue;
        let memory = attributeOriginals.get(node);
        if (!memory) attributeOriginals.set(node, (memory = new Map()));
        const next = translateValue(value, memory.get(name));
        memory.set(name, next);
        if (value !== next.applied) node.setAttribute(name, next.applied);
      }
    }
  }
}
