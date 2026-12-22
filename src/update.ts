import './update.css';
import { formatVersion, tauri, type PetPreferences, type UpdatePromptState } from './desktopApi';
import { isLanguage, setLanguage, t, translatePage } from './i18n';

translatePage();

const versionEl = document.querySelector<HTMLParagraphElement>('#update-version')!;
const notesEl = document.querySelector<HTMLDivElement>('#update-notes')!;
const progressBox = document.querySelector<HTMLElement>('#progress-box')!;
const progressLabel = document.querySelector<HTMLSpanElement>('#progress-label')!;
const progressDetail = document.querySelector<HTMLSpanElement>('#progress-detail')!;
const progressBar = document.querySelector<HTMLProgressElement>('#progress-bar')!;
const errorEl = document.querySelector<HTMLParagraphElement>('#update-error')!;
const ignoreVersionBtn = document.querySelector<HTMLButtonElement>('#btn-ignore-version')!;
const ignoreBtn = document.querySelector<HTMLButtonElement>('#btn-ignore')!;
const updateBtn = document.querySelector<HTMLButtonElement>('#btn-update')!;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// What is on screen, kept so it can be re-rendered when the language changes.
let lastState: UpdatePromptState | null = null;
let fixedError: string | null = null;

function showFixedError(message: string): void {
  fixedError = message;
  errorEl.textContent = t(message);
  errorEl.hidden = false;
}

function render(state: UpdatePromptState): void {
  lastState = state;
  fixedError = null;
  versionEl.textContent = `${formatVersion(state.currentVersion)} → ${formatVersion(state.version)}`;
  const notes = state.notes.trim();
  notesEl.textContent = notes.length > 0 ? notes : t('This update includes improvements and bug fixes.');

  const busy = state.phase === 'downloading' || state.phase === 'installing';
  ignoreVersionBtn.hidden = !state.allowIgnoreVersion;
  ignoreVersionBtn.disabled = busy;
  ignoreBtn.disabled = busy;
  updateBtn.disabled = busy;
  updateBtn.textContent = t(state.phase === 'error' ? 'Retry Update' : 'Update');

  if (state.phase === 'downloading') {
    progressBox.hidden = false;
    progressLabel.textContent = t('Downloading update…');
    if (state.total && state.total > 0) {
      const ratio = Math.min(100, Math.round((state.downloaded / state.total) * 100));
      progressBar.max = 100;
      progressBar.value = ratio;
      progressDetail.textContent = `${ratio}% (${formatBytes(state.downloaded)} / ${formatBytes(state.total)})`;
    } else {
      progressBar.removeAttribute('value');
      progressDetail.textContent = formatBytes(state.downloaded);
    }
  } else if (state.phase === 'installing') {
    progressBox.hidden = false;
    progressLabel.textContent = t('Verifying and installing update…');
    progressDetail.textContent = t('Restarting automatically soon');
    progressBar.max = 100;
    progressBar.value = 100;
  } else {
    progressBox.hidden = true;
    progressDetail.textContent = '';
  }

  if (state.phase === 'error' && state.error) {
    errorEl.textContent = state.error;
    errorEl.hidden = false;
  } else {
    errorEl.textContent = '';
    errorEl.hidden = true;
  }
}

async function init(): Promise<void> {
  if (!tauri) {
    showFixedError('Open the update window from the pet.');
    ignoreBtn.disabled = true;
    updateBtn.disabled = true;
    return;
  }

  const currentWindow = tauri.window.getCurrentWindow();
  void currentWindow
    .listen<UpdatePromptState>('update-state', ({ payload }) => {
      render(payload);
    })
    .catch(console.error);
  void currentWindow
    .listen<PetPreferences>('pet-preferences', ({ payload }) => {
      if (!isLanguage(payload.language) || !setLanguage(payload.language)) return;
      translatePage();
      if (lastState) render(lastState);
      else if (fixedError) showFixedError(fixedError);
    })
    .catch(console.error);

  try {
    const state = await tauri.core.invoke<UpdatePromptState | null>('get_update_state');
    if (state) {
      render(state);
    } else {
      await tauri.core.invoke('dismiss_update');
    }
  } catch (error) {
    console.error('failed to load update state', error);
    showFixedError('Failed to read update info. Close this window and try again.');
  }
}

updateBtn.addEventListener('click', () => {
  if (!tauri || updateBtn.disabled) return;
  void tauri.core.invoke('install_pending_update').catch((error) => {
    console.error('failed to install update', error);
  });
});

ignoreBtn.addEventListener('click', () => {
  if (!tauri || ignoreBtn.disabled) return;
  void tauri.core.invoke('dismiss_update').catch(console.error);
});

ignoreVersionBtn.addEventListener('click', () => {
  if (!tauri || ignoreVersionBtn.disabled) return;
  void tauri.core.invoke('ignore_current_update_version').catch(console.error);
});

void init();
