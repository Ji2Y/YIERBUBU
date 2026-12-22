import './settings.css';
import {
  BUILTIN_AIRPODS_MAX_ID,
  accessoryStorageKey,
  builtinAccessoriesFor,
  type SavedAccessoryState,
} from './accessories';
import { BUILTIN_PACK_ID, legacyCharacterToRef, refToLegacyCharacter } from './characters/builtin/catalog';
import { sameCharacterRef } from './characters/catalog';
import type { AccessorySummary, CharacterRef, MemberSummary, PackSummary } from './characters/types';
import {
  defaultRestReminder,
  formatVersion,
  tauri,
  type AutostartState,
  type CharacterActivationResponse,
  type CharacterSelectionSnapshot,
  type LinuxInputStatus,
  type MacosInputStatus,
  type ManualCheckResult,
  type PackError,
  type PetPreferences,
  type PetSettings,
  type PreferenceChange,
  type RestReminderPreferences,
  type UpdateMode,
  type CameraTiming,
  defaultCameraTiming,
  normalizeCameraTiming,
} from './desktopApi';
import { getLanguage, isLanguage, setLanguage, t, translatePage } from './i18n';
import { defaultKeyboardLayout, isKeyboardLayout } from './keyboard';
import { cameraStatusKey, describeCameraStatus, readCameraStatus } from './presence/status';

// Static text first, so the window never shows the other language once it appears.
translatePage();

const form = document.querySelector<HTMLFormElement>('#settings')!;
const fields = document.querySelector<HTMLFieldSetElement>('#settings-fields')!;
const status = document.querySelector<HTMLParagraphElement>('#settings-status')!;
const appVersionLabel = document.querySelector<HTMLSpanElement>('#app-version')!;
const updateCheckAction = document.querySelector<HTMLButtonElement>('#update-check-action')!;
const updateCheckLatest = document.querySelector<HTMLSpanElement>('#update-check-latest')!;
const updateMessage = document.querySelector<HTMLParagraphElement>('#update-message')!;
const updateModeSelect = document.querySelector<HTMLSelectElement>('#update-mode')!;
const languageSelect = document.querySelector<HTMLSelectElement>('#language')!;
const ranges = (['scale', 'opacity'] as const).map((kind) => ({
  kind,
  input: document.querySelector<HTMLInputElement>(`#pet-${kind}`)!,
  output: document.querySelector<HTMLOutputElement>(`#${kind}-value`)!,
}));
const deviceDirection = document.querySelector<HTMLSelectElement>('#device-direction')!;
const keyboardLayout = document.querySelector<HTMLSelectElement>('#keyboard-layout')!;
const autostartInput = document.querySelector<HTMLInputElement>('#autostart')!;
const autostartGameModeRow = document.querySelector<HTMLDivElement>('#autostart-game-mode-row')!;
const autostartGameModeInput = document.querySelector<HTMLInputElement>('#autostart-game-mode')!;
const autostartStatus = document.querySelector<HTMLParagraphElement>('#autostart-status')!;
const gameMode = document.querySelector<HTMLElement>('#game-mode')!;
const gameModeAction = document.querySelector<HTMLButtonElement>('#game-mode-action')!;
const gameModeActive = document.querySelector<HTMLSpanElement>('#game-mode-active')!;
const gameModeStatus = document.querySelector<HTMLParagraphElement>('#game-mode-status')!;
const gameModeDialog = document.querySelector<HTMLDialogElement>('#game-mode-dialog')!;
const macosInput = document.querySelector<HTMLDivElement>('#macos-input')!;
const macosInputAction = document.querySelector<HTMLButtonElement>('#macos-input-action')!;
const macosInputStatus = document.querySelector<HTMLParagraphElement>('#macos-input-status')!;
const macosOverFullscreen = document.querySelector<HTMLDivElement>('#macos-over-fullscreen')!;
const linuxInputStatus = document.querySelector<HTMLParagraphElement>('#linux-input-status')!;
const restReminderEnabled = document.querySelector<HTMLInputElement>('#rest-reminder-enabled')!;
const restReminderOptions = document.querySelector<HTMLFieldSetElement>('#rest-reminder-options')!;
const restReminderMinutes = document.querySelector<HTMLInputElement>('#rest-reminder-minutes')!;
const restReminderCondition = document.querySelector<HTMLSelectElement>('#rest-reminder-condition')!;
const restReminderRule = document.querySelector<HTMLParagraphElement>('#rest-reminder-rule')!;
const characterPacksPanel = document.querySelector<HTMLElement>('#character-packs-panel')!;
const appearanceAccessories = document.querySelector<HTMLDivElement>('#appearance-accessories')!;
const importPackAction = document.querySelector<HTMLButtonElement>('#import-pack-action')!;
const switchBuiltinAction = document.querySelector<HTMLButtonElement>('#switch-builtin-action')!;
const packStatus = document.querySelector<HTMLParagraphElement>('#pack-status')!;
const cameraPresenceInput = document.querySelector<HTMLInputElement>('input[name="cameraPresence"]')!;
const cameraPresenceStatus = document.querySelector<HTMLParagraphElement>('#camera-presence-status')!;
const cameraPresenceDiagnostics = document.querySelector<HTMLParagraphElement>('#camera-presence-diagnostics')!;
const gazeCalibrateAction = document.querySelector<HTMLButtonElement>('#gaze-calibrate-action')!;
const cameraTimingInputs = [...document.querySelectorAll<HTMLInputElement>('.camera-timing-input')];
const cameraBossMode = document.querySelector<HTMLInputElement>('#camera-boss-mode')!;
let savedCameraTiming: CameraTiming = { ...defaultCameraTiming };
const gazeStatusLine = document.querySelector<HTMLParagraphElement>('#gaze-status')!;
const characterPackList = document.querySelector<HTMLUListElement>('#character-pack-list')!;
const linuxInputLabels: Record<LinuxInputStatus, string> = {
  running: 'X11 global keyboard & mouse sync is ready. Pause it from the pet\'s right-click menu.',
  wayland: 'This is a Wayland session, so the pet only responds to input inside its own window. To sync actions while typing in other apps, log out and choose "Ubuntu on Xorg" on the login screen. Always-on-top and position restore may also be limited by Wayland.',
  unavailable: 'Unable to start global keyboard & mouse sync. Make sure you are using an "Ubuntu on Xorg" session with libx11-6 and libxi6 installed, then reopen the app.',
};
const macosInputLabels: Record<MacosInputStatus, { action?: string; detail: string }> = {
  running: { action: 'Pause', detail: 'The pet can respond to keyboard & mouse in the background.' },
  paused: { action: 'Resume', detail: 'Global keyboard & mouse sync is paused.' },
  needsPermission: {
    action: 'Request Access',
    detail: 'Allow YIERBUBU in System Settings > Privacy & Security > Input Monitoring. If prompted, reopen the app.',
  },
  unavailable: { action: 'Retry', detail: 'Unable to enable keyboard & mouse sync for now. Try again or reopen the app.' },
  unsupported: { detail: 'Global keyboard & mouse sync requires macOS 10.15 or later.' },
};
let macosInputState: MacosInputStatus | undefined;
let macosInputUpdating = false;
let macosInputRefreshPending = false;
let autostartEnabled = false;
let autostartGameMode: boolean | undefined;
let autostartUpdating = false;
let currentGameMode = false;
let updateChecking = false;
let saving = Promise.resolve();
let savedRestReminder = defaultRestReminder;
let restReminderRevision = 0;
let installedPacks: PackSummary[] = [];
let activeSelection: CharacterRef = legacyCharacterToRef('一二');
let activeSelectionVersion = 0;
let packBusy = false;
let savedAccessories: Record<string, SavedAccessoryState> = {};
let savedLegacyHeadphones = false;

function showPackStatus(message: string, tone: 'info' | 'error' = 'info'): void {
  if (!message) {
    packStatus.textContent = '';
    delete packStatus.dataset.tone;
    packStatus.hidden = true;
    return;
  }
  packStatus.textContent = message;
  packStatus.dataset.tone = tone;
  packStatus.hidden = false;
}

function formatPackError(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const pe = error as Partial<PackError>;
    const codePart = pe.code ? ` [${pe.code}]` : '';
    const fieldPart = pe.field ? ` (${pe.field})` : '';
    return `${pe.message || fallback}${codePart}${fieldPart}`;
  }
  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
}

function formatCapabilities(members: readonly [MemberSummary, MemberSummary]): string {
  const triggerLabels: Record<string, string> = {
    pointer: 'Gestures',
    menu: 'Right-click menu',
    idle: 'Idle',
    random: 'Random',
    restReminder: 'Rest reminder',
    entrance: 'Entrance',
    exit: 'Exit',
  };
  const found = new Set<string>();
  let menuCount = 0;
  let accessoryCount = 0;
  for (const m of members) {
    menuCount += m.menuActions?.length ?? 0;
    accessoryCount += m.accessories?.length ?? 0;
    for (const trigger of m.supportedTriggers ?? []) {
      found.add(trigger);
    }
  }
  const tags = [t('Basic actions (typing / mouse / sitting / blinking)')];
  if (accessoryCount > 0) tags.push(t('Accessories ({count})', { count: accessoryCount }));
  for (const key of ['pointer', 'menu', 'idle', 'random', 'restReminder', 'entrance', 'exit']) {
    if (!found.has(key)) continue;
    if (key === 'menu' && menuCount > 0) tags.push(t('Right-click menu ({count})', { count: menuCount }));
    else tags.push(t(triggerLabels[key]));
  }
  return tags.join(' · ');
}

function syncBuiltinRadios(): void {
  const legacy = refToLegacyCharacter(activeSelection);
  for (const input of form.querySelectorAll<HTMLInputElement>('input[type="radio"][name="character"]')) {
    input.checked = legacy !== undefined && input.value === legacy;
  }
  switchBuiltinAction.hidden = activeSelection.packId === BUILTIN_PACK_ID;
}

function activeMemberAccessories(): readonly AccessorySummary[] {
  if (activeSelection.packId === BUILTIN_PACK_ID) {
    return builtinAccessoriesFor(refToLegacyCharacter(activeSelection) ?? '一二');
  }
  const pack = installedPacks.find((p) => p.id === activeSelection.packId);
  const member = pack?.members.find((m) => m.id === activeSelection.memberId);
  return member?.accessories ?? [];
}

function savedAccessoryStateFor(accessory: AccessorySummary): SavedAccessoryState {
  const key = accessoryStorageKey(activeSelection.packId, activeSelection.memberId, accessory.id);
  const saved = savedAccessories[key];
  if (saved) return saved;
  if (activeSelection.packId === BUILTIN_PACK_ID && accessory.id === BUILTIN_AIRPODS_MAX_ID) {
    return { enabled: savedLegacyHeadphones };
  }
  return { enabled: accessory.defaultEnabled === true };
}

function commitAccessoryChange(
  accessoryId: string,
  enabled: boolean,
  explicitModel?: string,
  explicitVariant?: string,
): void {
  const key = accessoryStorageKey(activeSelection.packId, activeSelection.memberId, accessoryId);
  const prev = savedAccessories[key];
  const next: SavedAccessoryState = {
    enabled,
    ...(explicitModel !== undefined ? { model: explicitModel } : prev?.model ? { model: prev.model } : {}),
    ...(explicitVariant !== undefined ? { variant: explicitVariant } : prev?.variant ? { variant: prev.variant } : {}),
  };
  savedAccessories = { ...savedAccessories, [key]: next };
  if (activeSelection.packId === BUILTIN_PACK_ID && accessoryId === BUILTIN_AIRPODS_MAX_ID) {
    savedLegacyHeadphones = enabled;
  }
  renderAppearanceAccessories();
  saving = saving.then(async () => {
    await savePreference({
      kind: 'accessory',
      value: {
        accessoryId,
        enabled,
        ...(explicitModel !== undefined ? { model: explicitModel } : {}),
        ...(explicitVariant !== undefined ? { variant: explicitVariant } : {}),
      },
    });
  });
}

function renderAppearanceAccessories(): void {
  const accessories = activeMemberAccessories();
  appearanceAccessories.replaceChildren();
  appearanceAccessories.hidden = accessories.length === 0;
  if (!accessories.length) return;

  for (const acc of accessories) {
    const state = savedAccessoryStateFor(acc);
    const enabled = state.enabled === true;
    const models = acc.models ?? [];
    const variants = acc.variants ?? [];
    const hasSubOptions = models.length > 0 || variants.length > 0;
    const resolvedModel = (state.model && models.some((m) => m.id === state.model) ? state.model : undefined)
      ?? acc.defaultModel
      ?? models[0]?.id;
    const resolvedVariant = (state.variant && variants.some((v) => v.id === state.variant) ? state.variant : undefined)
      ?? acc.defaultVariant
      ?? variants[0]?.id;

    const block = document.createElement('div');
    block.className = 'accessory-block';
    block.dataset.accessoryId = acc.id;

    const toggleRow = document.createElement('label');
    toggleRow.className = 'switch-row';
    toggleRow.append(document.createTextNode(t(acc.label)));
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = enabled;
    checkbox.dataset.accessoryToggle = acc.id;
    checkbox.addEventListener('change', () => {
      commitAccessoryChange(acc.id, checkbox.checked);
    });
    toggleRow.append(checkbox);
    block.append(toggleRow);

    if (hasSubOptions) {
      const sub = document.createElement('div');
      sub.className = 'sub-option accessory-options';
      sub.hidden = !enabled;

      if (models.length > 0) {
        const modelRow = document.createElement('label');
        modelRow.className = 'switch-row';
        modelRow.append(document.createTextNode(t('Model')));
        const select = document.createElement('select');
        select.dataset.accessoryModel = acc.id;
        for (const m of models) {
          const opt = document.createElement('option');
          opt.value = m.id;
          opt.textContent = t(m.label);
          if (m.id === resolvedModel) opt.selected = true;
          select.append(opt);
        }
        select.addEventListener('change', () => {
          commitAccessoryChange(acc.id, true, select.value, undefined);
        });
        modelRow.append(select);
        sub.append(modelRow);
      }

      if (variants.length > 0) {
        const variantRow = document.createElement('label');
        variantRow.className = 'switch-row';
        variantRow.append(document.createTextNode(t('Color')));

        const controlWrap = document.createElement('span');
        controlWrap.className = 'accessory-select-wrap';
        const activeVariantSpec = variants.find((v) => v.id === resolvedVariant);
        if (activeVariantSpec?.swatch) {
          const dot = document.createElement('span');
          dot.className = 'accessory-swatch';
          dot.style.background = activeVariantSpec.swatch;
          dot.setAttribute('aria-hidden', 'true');
          controlWrap.append(dot);
        }

        const select = document.createElement('select');
        select.dataset.accessoryVariant = acc.id;
        select.setAttribute('aria-label', t('{name} color', { name: t(acc.label) }));
        for (const v of variants) {
          const opt = document.createElement('option');
          opt.value = v.id;
          opt.textContent = t(v.label);
          if (v.id === resolvedVariant) opt.selected = true;
          select.append(opt);
        }
        select.addEventListener('change', () => {
          commitAccessoryChange(acc.id, true, undefined, select.value);
        });
        controlWrap.append(select);
        variantRow.append(controlWrap);
        sub.append(variantRow);
      }

      block.append(sub);
    }

    appearanceAccessories.append(block);
  }
}

function renderCharacterPacks(): void {
  syncBuiltinRadios();
  renderAppearanceAccessories();
  characterPackList.replaceChildren();
  if (!installedPacks.length) {
    const empty = document.createElement('li');
    empty.className = 'pack-empty';
    empty.textContent = t('No external character packs imported yet. Click "Import .ybpack" above to add a local pack.');
    characterPackList.append(empty);
    return;
  }
  for (const pack of installedPacks) {
    const isPackActive = activeSelection.packId === pack.id;
    const li = document.createElement('li');
    li.className = 'pack-card';
    li.dataset.packId = pack.id;
    li.dataset.active = String(isPackActive);

    const header = document.createElement('div');
    header.className = 'pack-card-header';
    const title = document.createElement('span');
    title.className = 'pack-card-title';
    title.textContent = pack.name;
    title.title = `${pack.name} (${pack.id})`;
    const meta = document.createElement('span');
    meta.className = 'pack-card-meta';
    meta.textContent = `v${pack.version} · ${pack.author}`;
    meta.title = `${pack.author} · ${pack.id}`;
    header.append(title, meta);

    const membersRow = document.createElement('div');
    membersRow.className = 'pack-card-members';
    for (const member of pack.members) {
      const ref: CharacterRef = { packId: pack.id, memberId: member.id };
      const selected = sameCharacterRef(activeSelection, ref);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pack-member-btn';
      btn.textContent = member.name;
      btn.title = `${pack.name} / ${member.name} (${member.id})`;
      btn.setAttribute('aria-pressed', String(selected));
      btn.disabled = packBusy;
      btn.addEventListener('click', () => {
        void activateCharacterSelection(ref);
      });
      membersRow.append(btn);
    }

    const footer = document.createElement('div');
    footer.className = 'pack-card-footer';
    const caps = document.createElement('span');
    caps.className = 'pack-capabilities';
    caps.textContent = formatCapabilities(pack.members);

    const uninstallBtn = document.createElement('button');
    uninstallBtn.type = 'button';
    uninstallBtn.className = 'pack-uninstall-btn';
    uninstallBtn.textContent = isPackActive ? t('In use') : t('Uninstall');
    uninstallBtn.disabled = packBusy || isPackActive;
    uninstallBtn.title = isPackActive
      ? t('Switch back to a built-in character or another pack before uninstalling')
      : t('Uninstall {name}', { name: pack.name });
    uninstallBtn.addEventListener('click', () => {
      void uninstallPack(pack);
    });
    footer.append(caps, uninstallBtn);

    li.append(header, membersRow, footer);
    characterPackList.append(li);
  }
}

async function refreshInstalledPacks(): Promise<void> {
  if (!tauri) return;
  try {
    installedPacks = await tauri.core.invoke<PackSummary[]>('list_character_packs');
    renderCharacterPacks();
  } catch (error) {
    showPackStatus(formatPackError(error, t('Failed to read installed character packs.')), 'error');
  }
}

async function activateCharacterSelection(selection: CharacterRef): Promise<void> {
  if (!tauri || packBusy) return;
  packBusy = true;
  importPackAction.disabled = true;
  renderCharacterPacks();
  try {
    const res = await tauri.core.invoke<CharacterActivationResponse>('request_character_selection', {
      selection,
    });
    if (res.status === 'deferred') {
      showPackStatus(t('The pet is currently hidden. Takes effect once the pet is shown.'), 'info');
    } else {
      showPackStatus(t('Switching character…'), 'info');
    }
  } catch (error) {
    showPackStatus(formatPackError(error, t('Failed to switch character.')), 'error');
  } finally {
    packBusy = false;
    importPackAction.disabled = false;
    renderCharacterPacks();
  }
}

async function importPack(): Promise<void> {
  if (!tauri || packBusy) return;
  packBusy = true;
  importPackAction.disabled = true;
  renderCharacterPacks();
  try {
    const pickedPath = await tauri.core.invoke<string | null>('pick_character_pack_file');
    if (!pickedPath) return;
    showPackStatus(t('Verifying and importing character pack…'), 'info');
    const summary = await tauri.core.invoke<PackSummary>('install_character_pack', { path: pickedPath });
    await refreshInstalledPacks();
    showPackStatus(t('Imported character pack "{name}". Click a member below to use it.', { name: summary.name }), 'info');
  } catch (error) {
    showPackStatus(formatPackError(error, t('Failed to import character pack.')), 'error');
  } finally {
    packBusy = false;
    importPackAction.disabled = false;
    renderCharacterPacks();
  }
}

async function uninstallPack(pack: PackSummary): Promise<void> {
  if (!tauri || packBusy) return;
  packBusy = true;
  importPackAction.disabled = true;
  renderCharacterPacks();
  try {
    await tauri.core.invoke('uninstall_character_pack', { packId: pack.id });
    await refreshInstalledPacks();
    showPackStatus(t('Uninstalled character pack "{name}".', { name: pack.name }), 'info');
  } catch (error) {
    showPackStatus(formatPackError(error, t('Failed to uninstall character pack.')), 'error');
  } finally {
    packBusy = false;
    importPackAction.disabled = false;
    renderCharacterPacks();
  }
}

function isUpdateMode(value: string): value is UpdateMode {
  return value === 'manual' || value === 'auto';
}

function showUpdateMessage(text: string, tone: 'info' | 'error'): void {
  updateMessage.textContent = text;
  updateMessage.dataset.tone = tone;
  updateMessage.hidden = false;
}

function clearUpdateMessage(): void {
  updateMessage.textContent = '';
  delete updateMessage.dataset.tone;
  updateMessage.hidden = true;
}

function resetUpdateCheckButton(): void {
  updateCheckLatest.hidden = true;
  updateCheckAction.hidden = false;
  updateCheckAction.disabled = false;
  updateCheckAction.textContent = t('Check for Updates');
}

async function runUpdateCheck(): Promise<void> {
  if (!tauri || updateChecking) return;
  updateChecking = true;
  clearUpdateMessage();
  updateCheckLatest.hidden = true;
  updateCheckAction.hidden = false;
  updateCheckAction.disabled = true;
  updateCheckAction.textContent = t('Checking…');
  try {
    const result = await tauri.core.invoke<ManualCheckResult>('check_for_updates');
    if (result.status === 'upToDate') {
      updateCheckAction.hidden = true;
      updateCheckLatest.hidden = false;
      clearUpdateMessage();
    } else if (result.status === 'available') {
      resetUpdateCheckButton();
      showUpdateMessage(t('New version available: {version}', { version: formatVersion(result.version) }), 'info');
    } else {
      resetUpdateCheckButton();
      showUpdateMessage(result.message || t('Update check failed. Check your network and try again.'), 'error');
    }
  } catch (error) {
    console.error('failed to check for updates', error);
    resetUpdateCheckButton();
    showUpdateMessage(t('Update check failed. Check your network and try again.'), 'error');
  } finally {
    updateChecking = false;
  }
}

function displayPercentage(input: HTMLInputElement, output: HTMLOutputElement): void {
  const label = `${input.value}%`;
  output.value = label;
  input.setAttribute('aria-valuetext', label);
}

function displayAutostart(enabled: boolean, gameModeState: boolean | undefined): void {
  autostartEnabled = enabled;
  autostartGameMode = gameModeState;
  autostartInput.checked = enabled;
  autostartGameModeRow.hidden = gameModeState === undefined || !enabled;
  autostartGameModeInput.checked = gameModeState === true;
}

function showAutostartStatus(message: string, tone?: 'error'): void {
  autostartStatus.textContent = message;
  if (tone) {
    autostartStatus.dataset.tone = tone;
  } else {
    delete autostartStatus.dataset.tone;
  }
}

function updateRestReminderOptions(): void {
  restReminderOptions.disabled = !restReminderEnabled.checked;
  restReminderRule.textContent = restReminderCondition.value === 'interval'
    ? t('Remind at the set interval; the timer keeps running while slacking off.')
    : t('The timer restarts when the pet spins in its chair or sneaks a look at its phone.');
}

function displayRestReminder(preferences: RestReminderPreferences): void {
  restReminderEnabled.checked = preferences.enabled;
  restReminderMinutes.value = String(preferences.minutes);
  restReminderCondition.value = preferences.condition;
  updateRestReminderOptions();
}

function displayPreferences(preferences: PetPreferences, overFullscreen?: boolean): void {
  for (const { kind, input, output } of ranges) {
    input.value = String(preferences[kind]);
    displayPercentage(input, output);
  }
  deviceDirection.value = String(preferences.devicesFacePet);
  keyboardLayout.value = isKeyboardLayout(preferences.keyboardLayout)
    ? preferences.keyboardLayout : defaultKeyboardLayout;
  updateModeSelect.value = isUpdateMode(preferences.updateMode) ? preferences.updateMode : 'manual';
  languageSelect.value = isLanguage(preferences.language) ? preferences.language : getLanguage();
  macosOverFullscreen.hidden = overFullscreen === undefined;
  for (const input of form.querySelectorAll<HTMLInputElement>('input[type="radio"], input[type="checkbox"]')) {
    if (
      input === autostartInput
      || input === autostartGameModeInput
      || input === restReminderEnabled
      || input.closest('#appearance-accessories')
    ) {
      continue;
    }
    if (input.name === 'overFullscreen') {
      input.checked = overFullscreen === true;
      continue;
    }
    const value = preferences[input.name as keyof PetPreferences];
    input.checked = input.type === 'radio' ? input.value === String(value) : value === true;
  }
  savedLegacyHeadphones = preferences.headphones === true;
  savedAccessories = { ...(preferences.accessories ?? {}) };
  renderAppearanceAccessories();
  savedRestReminder = preferences.restReminder ?? defaultRestReminder;
  displayRestReminder(savedRestReminder);
  displayCameraStatus();
  savedCameraTiming = normalizeCameraTiming(preferences.cameraTiming);
  displayCameraTiming(savedCameraTiming);
}

function displayCameraTiming(timing: CameraTiming): void {
  for (const input of cameraTimingInputs) {
    const key = input.dataset.timing as Exclude<keyof CameraTiming, 'bossMode'>;
    input.value = String(timing[key]);
  }
  cameraBossMode.checked = timing.bossMode;
}

function showError(message: string, error?: unknown): void {
  if (error) console.error(message, error);
  status.textContent = message;
  status.hidden = false;
}

async function loadSettings(): Promise<void> {
  if (!tauri) {
    characterPacksPanel.hidden = true;
    showError(t('Open Settings from the pet.'));
    return;
  }
  characterPacksPanel.hidden = false;
  try {
    const {
      appVersion,
      preferences,
      characterSelection,
      selectionVersion,
      selectionFallbackReason,
      autostart,
      autostartGameMode: autostartGameModeEnabled,
      gameMode: gameModeEnabled,
      macosInput,
      overFullscreen,
      linuxInput,
    } = await tauri.core.invoke<PetSettings>('get_pet_settings');
    // The page started in the cached language; follow the saved setting if they differ.
    if (setLanguage(isLanguage(preferences.language) ? preferences.language : getLanguage())) translatePage();
    appVersionLabel.textContent = t('Current version {version}', { version: formatVersion(appVersion) });
    currentGameMode = gameModeEnabled === true;
    activeSelection = characterSelection ?? legacyCharacterToRef(preferences.character);
    activeSelectionVersion = selectionVersion ?? 0;
    displayPreferences(preferences, overFullscreen);
    syncBuiltinRadios();
    displayAutostart(autostart, autostartGameModeEnabled);
    displayMacosInput(macosInput);
    gameMode.hidden = gameModeEnabled === undefined;
    gameModeAction.hidden = gameModeEnabled === true;
    gameModeActive.hidden = gameModeEnabled !== true;
    linuxInputStatus.hidden = linuxInput === undefined;
    linuxInputStatus.textContent = linuxInput === undefined ? '' : t(linuxInputLabels[linuxInput]);
    if (selectionFallbackReason) {
      showPackStatus(selectionFallbackReason, 'error');
    }
    await refreshInstalledPacks();
    fields.disabled = false;
  } catch (error) {
    showError(t('Failed to read settings.'), error);
  }
}

gameModeAction.addEventListener('click', () => {
  gameModeStatus.textContent = '';
  gameModeDialog.showModal();
});

gameModeDialog.addEventListener('submit', async (event) => {
  if (!tauri || event.submitter?.getAttribute('value') !== 'restart') return;
  event.preventDefault();
  fields.disabled = true;
  gameModeDialog.close();
  gameModeStatus.textContent = t('Requesting Windows administrator permission…');
  try {
    await saving;
    await tauri.core.invoke('restart_in_game_mode');
  } catch (error) {
    gameModeStatus.textContent = typeof error === 'string' ? error : t('Unable to restart YIERBUBU. Please try again.');
    fields.disabled = false;
    gameModeAction.focus();
  }
});

function displayMacosInput(state: MacosInputStatus | undefined): void {
  macosInputState = state;
  macosInput.hidden = state === undefined;
  if (state === undefined) return;
  const { action, detail } = macosInputLabels[state];
  macosInputAction.hidden = action === undefined;
  macosInputAction.textContent = action === undefined ? '' : t(action);
  macosInputStatus.textContent = t(detail);
}

async function updateMacosInput(enabled?: boolean): Promise<void> {
  if (!tauri || macosInputState === undefined) return;
  const refreshing = enabled === undefined;
  if (macosInputUpdating) {
    if (refreshing) macosInputRefreshPending = true;
    return;
  }
  macosInputUpdating = true;
  macosInputAction.disabled = true;
  try {
    if (refreshing) {
      const settings = await tauri.core.invoke<PetSettings>('get_pet_settings');
      displayMacosInput(settings.macosInput);
    } else {
      displayMacosInput(await tauri.core.invoke<MacosInputStatus>('set_macos_input', { enabled }));
      status.hidden = true;
    }
  } catch (error) {
    showError(t(refreshing ? 'Failed to read keyboard & mouse sync status.' : 'Failed to update keyboard & mouse sync status.'), error);
  } finally {
    macosInputUpdating = false;
    macosInputAction.disabled = false;
    if (macosInputRefreshPending) {
      macosInputRefreshPending = false;
      void updateMacosInput();
    }
  }
}

window.addEventListener('focus', () => {
  void updateMacosInput();
});

macosInputAction.addEventListener('click', () => {
  void updateMacosInput(macosInputState !== 'running');
});

function preferenceFor(input: EventTarget | null): PreferenceChange | undefined {
  if (input === updateModeSelect && isUpdateMode(updateModeSelect.value)) {
    return { kind: 'updateMode', value: updateModeSelect.value };
  }
  if (input === languageSelect && isLanguage(languageSelect.value)) {
    return { kind: 'language', value: languageSelect.value };
  }
  if (input === deviceDirection) return { kind: 'devicesFacePet', value: deviceDirection.value === 'true' };
  if (input === keyboardLayout && isKeyboardLayout(keyboardLayout.value)) {
    return { kind: 'keyboardLayout', value: keyboardLayout.value };
  }
  if (!(input instanceof HTMLInputElement)) return;
  switch (input.name) {
    case 'character':
      return { kind: 'character', value: input.value === '布布' ? '布布' : '一二' };
    case 'alwaysOnTop':
      return { kind: 'alwaysOnTop', value: input.checked };
    case 'keyProjection':
      return { kind: 'keyProjection', value: input.checked };
    case 'cameraPresence':
      return { kind: 'cameraPresence', value: input.checked };
    case 'overFullscreen':
      return { kind: input.name, value: input.checked };
  }
}

async function updateAutostart(enabled: boolean, gameModeRequested: boolean): Promise<void> {
  if (!tauri || autostartUpdating) {
    displayAutostart(autostartEnabled, autostartGameMode);
    return;
  }
  autostartUpdating = true;
  autostartInput.disabled = true;
  autostartGameModeInput.disabled = true;
  const mayRequestElevation =
    autostartGameMode !== undefined &&
    !currentGameMode &&
    (gameModeRequested || autostartGameMode === true);
  showAutostartStatus(mayRequestElevation ? t('Requesting Windows administrator permission…') : '');
  try {
    const result = await tauri.core.invoke<AutostartState>('set_autostart', {
      enabled,
      gameMode: gameModeRequested,
    });
    displayAutostart(result.enabled, result.gameMode);
    showAutostartStatus('');
    status.hidden = true;
  } catch (error) {
    displayAutostart(autostartEnabled, autostartGameMode);
    showAutostartStatus(
      typeof error === 'string' ? error : t('Failed to update launch at login. Please try again.'),
      'error',
    );
  } finally {
    autostartUpdating = false;
    autostartInput.disabled = false;
    autostartGameModeInput.disabled = false;
  }
}

autostartInput.addEventListener('change', () => {
  void updateAutostart(autostartInput.checked, false);
});

autostartGameModeInput.addEventListener('change', () => {
  void updateAutostart(true, autostartGameModeInput.checked);
});

async function savePreference(change: PreferenceChange): Promise<boolean> {
  try {
    await tauri?.core.invoke('set_pet_preference', { change });
    status.hidden = true;
    return true;
  } catch (error) {
    showError(t('Failed to save settings.'), error);
    return false;
  }
}

for (const { kind, input, output } of ranges) {
  let pending: number | undefined;
  let queued = false;
  input.addEventListener('input', () => {
    displayPercentage(input, output);
    pending = input.valueAsNumber;
    if (queued) return;
    queued = true;
    saving = saving.then(async () => {
      // When dragging outpaces settings updates, skip intermediate values and keep the last selection.
      while (pending !== undefined) {
        const value = pending;
        pending = undefined;
        await savePreference({ kind, value });
      }
      queued = false;
    });
  });
}

updateCheckAction.addEventListener('click', () => {
  void runUpdateCheck();
});
importPackAction.addEventListener('click', () => {
  void importPack();
});
switchBuiltinAction.addEventListener('click', () => {
  void activateCharacterSelection(legacyCharacterToRef('一二'));
});

form.addEventListener('submit', (event) => event.preventDefault());
form.addEventListener('change', (event) => {
  if (event.target === cameraBossMode || (event.target instanceof HTMLInputElement && cameraTimingInputs.includes(event.target))) {
    if (event.target !== cameraBossMode && !(event.target as HTMLInputElement).reportValidity()) {
      displayCameraTiming(savedCameraTiming);
      return;
    }
    const value = { ...savedCameraTiming, bossMode: cameraBossMode.checked };
    for (const input of cameraTimingInputs) {
      const key = input.dataset.timing as Exclude<keyof CameraTiming, 'bossMode'>;
      if (Number.isInteger(input.valueAsNumber)) value[key] = input.valueAsNumber;
    }
    saving = saving.then(async () => {
      if (await savePreference({ kind: 'cameraTiming', value })) savedCameraTiming = value;
      else displayCameraTiming(savedCameraTiming);
    });
    return;
  }
  if (event.target === restReminderEnabled || event.target === restReminderMinutes || event.target === restReminderCondition) {
    if (event.target === restReminderMinutes && !restReminderMinutes.reportValidity()) {
      restReminderMinutes.value = String(savedRestReminder.minutes);
      return;
    }
    updateRestReminderOptions();
    const revision = ++restReminderRevision;
    const value: RestReminderPreferences = {
      enabled: restReminderEnabled.checked,
      minutes: Number.isInteger(restReminderMinutes.valueAsNumber) ? restReminderMinutes.valueAsNumber : savedRestReminder.minutes,
      condition: restReminderCondition.value === 'interval' ? 'interval' : 'noFishing',
    };
    saving = saving.then(async () => {
      if (await savePreference({ kind: 'restReminder', value })) savedRestReminder = value;
      else if (revision === restReminderRevision) displayRestReminder(savedRestReminder);
    });
    return;
  }
  const change = preferenceFor(event.target);
  if (!change) return;
  if (change.kind === 'character') {
    void activateCharacterSelection(legacyCharacterToRef(change.value));
    return;
  }
  saving = saving.then(async () => {
    const ok = await savePreference(change);
    if (ok && change.kind === 'updateMode' && change.value === 'auto') {
      void runUpdateCheck();
    }
    if (change.kind === 'language') {
      if (!ok) languageSelect.value = getLanguage();
      else if (change.value && setLanguage(change.value)) location.reload();
    }
  });
});

void tauri?.window.getCurrentWindow().listen<PetPreferences>('pet-preferences', ({ payload }) => {
  savedLegacyHeadphones = payload.headphones === true;
  savedAccessories = { ...(payload.accessories ?? {}) };
  renderAppearanceAccessories();
}).catch(console.error);

void tauri?.window.getCurrentWindow().listen<CharacterSelectionSnapshot>('pet-character-selection', ({ payload }) => {
  if (payload.version < activeSelectionVersion) return;
  activeSelectionVersion = payload.version;
  activeSelection = payload.selection;
  showPackStatus('');
  renderCharacterPacks();
}).catch(console.error);

// Another window (or this one) changed the language: reload so every dynamic text is re-rendered.
void tauri?.window.getCurrentWindow().listen<PetPreferences>('pet-preferences', ({ payload }) => {
  if (isLanguage(payload.language) && setLanguage(payload.language)) location.reload();
}).catch(console.error);

void loadSettings();

function displayCameraStatus(): void {
  const snapshot = cameraPresenceInput.checked ? readCameraStatus() : null;
  // Raw detector output (English) to help troubleshoot detection, e.g. from a screenshot.
  const diagnostics = snapshot?.status === 'watching' ? snapshot.diagnostics ?? '' : '';
  cameraPresenceDiagnostics.textContent = diagnostics ? t('Camera sees: {summary}', { summary: diagnostics }) : '';
  cameraPresenceDiagnostics.hidden = diagnostics === '';
  const gaze = describeGaze(snapshot);
  gazeStatusLine.textContent = gaze.text;
  if (gaze.error) gazeStatusLine.dataset.tone = 'error';
  else delete gazeStatusLine.dataset.tone;
  gazeCalibrateAction.disabled = !cameraPresenceInput.checked || snapshot?.status !== 'watching'
    || snapshot?.gaze?.calibrating !== undefined;
  const { text, error } = cameraPresenceInput.checked ? describeCameraStatus(snapshot) : { text: '', error: false };
  cameraPresenceStatus.textContent = text;
  cameraPresenceStatus.hidden = text === '';
  if (error) cameraPresenceStatus.dataset.tone = 'error';
  else delete cameraPresenceStatus.dataset.tone;
}

window.addEventListener('storage', (event) => {
  if (event.key === cameraStatusKey) displayCameraStatus();
});
cameraPresenceInput.addEventListener('change', () => window.setTimeout(displayCameraStatus, 300));
// Storage events are not guaranteed between separate native webviews, so also poll while visible.
window.setInterval(() => {
  if (!document.hidden) displayCameraStatus();
}, 2_000);

function describeGaze(snapshot: ReturnType<typeof readCameraStatus>): { text: string; error: boolean } {
  if (!cameraPresenceInput.checked) return { text: t('Turn on the camera to use eye tracking.'), error: false };
  const gaze = snapshot?.gaze;
  if (gaze?.calibrating) {
    return { text: t('Calibrating: look at the pet wherever it hops ({step}/{total})…', gaze.calibrating), error: false };
  }
  if (gaze?.message) return { text: t(gaze.message), error: true };
  if (gaze?.ready) {
    const text = t('Calibrated ({targets} spots, about ±{error} px). Stare at the pet for 3 s to get its attention.',
      { targets: gaze.targets, error: gaze.error ?? '?' });
    return { text: gaze.onPet ? `${text} ${t('You are looking at it now.')}` : text, error: false };
  }
  return { text: t('Not calibrated yet: click Calibrate, then look at the pet wherever it hops (about 20 s).'), error: false };
}

let gazeRequestTimer: number | undefined;

gazeCalibrateAction.addEventListener('click', () => {
  gazeCalibrateAction.disabled = true;
  gazeStatusLine.textContent = t('Starting calibration…');
  delete gazeStatusLine.dataset.tone;
  // If the pet never reports progress, say so instead of silently doing nothing.
  window.clearTimeout(gazeRequestTimer);
  gazeRequestTimer = window.setTimeout(() => {
    if (readCameraStatus()?.gaze?.calibrating) return;
    gazeStatusLine.textContent = t('The pet did not start calibrating. Make sure it is shown and the camera is watching, then try again.');
    gazeStatusLine.dataset.tone = 'error';
    gazeCalibrateAction.disabled = false;
  }, 6_000);
  void tauri?.core.invoke('request_gaze_calibration').catch((error: unknown) => {
    console.error(error);
    window.clearTimeout(gazeRequestTimer);
    gazeStatusLine.textContent = t('The pet did not start calibrating. Make sure it is shown and the camera is watching, then try again.');
    gazeStatusLine.dataset.tone = 'error';
    gazeCalibrateAction.disabled = false;
  });
});
