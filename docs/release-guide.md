# YIERBUBU Three-Platform Release and Auto-Update Guide

This document is for developers and AI agents. It records the complete standard process for YIERBUBU (Windows / macOS / Ubuntu), from bumping the version and building and signing on all three platforms to publishing to both GitHub and GitCode.

---

## 1. Dual-Source Update Architecture and File Layout

By default the client **tries GitCode first and automatically falls back to GitHub on failure** (both manifest fetching and installer downloads support automatic fallback):

- **GitCode manifest entry (option 1 · fixed raw URL in the repo)**:
  `https://raw.gitcode.com/RedIce007/YIERBUBU/raw/main/updater/latest-gitcode.json`
- **GitHub manifest entry (fixed Release latest URL)**:
  `https://github.com/RedIce007/YIERBUBU/releases/latest/download/latest.json`

### Files to Upload for Each Release

| Destination | Files to upload | Notes |
| --- | --- | --- |
| **GitHub Release (`vX.Y.Z`)** | `*-setup.exe`<br>`*_universal.dmg` (for manual install)<br>`*_universal.app.tar.gz` (for macOS auto-update)<br>`*_amd64.deb`<br>**`latest.json`** | `*.sig` and `SHA256SUMS-*.txt` can be kept for archival; the client only reads the `signature` field in `latest.json`. |
| **GitCode Release (`vX.Y.Z`)** | `*-setup.exe`<br>`*_universal.app.tar.gz`<br>`*_amd64.deb`<br>(optional: `*_universal.dmg` for manual download) | **No need to upload `*.sig`, `latest.json`, or checksum files**. The installers must be uploaded, otherwise the direct download links in `latest-gitcode.json` will 404 (the client will still fall back to GitHub, but the point of faster access in China is lost). |
| **GitCode repo `main` branch** | **`updater/latest-gitcode.json`** | Written automatically by the script's `--sync-repo`; takes effect once pushed to `main`. |

---

## 2. One-Time Key Setup (Only Once per Project)

Tauri auto-update uses a free **minisign** key pair to verify installer integrity (unrelated to paid Apple / Windows certificates).

### 2.1 Generate the Key Pair (Run Once on Any Machine)

Windows PowerShell:

```powershell
npx tauri signer generate -w "$env:USERPROFILE\.tauri\yierbubu.key"
```

macOS / Linux:

```bash
npx tauri signer generate -w "$HOME/.tauri/yierbubu.key"
```

- Set a password when prompted (press Enter to leave it empty, or set one and keep a careful record).
- Two files are generated:
  - `yierbubu.key`: the **private key**. Keep an encrypted or offline backup, and **never commit it to the git repository**.
  - `yierbubu.key.pub`: the **public key**.

### 2.2 Put the Public Key in the Repo

1. Copy the full public key string from `yierbubu.key.pub`;
2. Put it into `plugins.updater.pubkey` in `src-tauri/tauri.conf.json`;
3. Commit and push.

> **Important**: every installer that you want to be able to upgrade to a later version through in-app auto-update must have this public key built in at packaging time. A build with an empty public key cannot verify signatures of later versions.

### 2.3 Configure GitHub Actions Secrets (Enable Cloud Signing for All Three Platforms)

Go to the GitHub repo's `Settings → Secrets and variables → Actions → New repository secret` and add:

- `TAURI_SIGNING_PRIVATE_KEY`: the full text content of `yierbubu.key`;
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: the password set when generating the key (not needed if it was left empty).

When the CI workflows (`.github/workflows/release.yml` and `.github/workflows/linux.yml`) detect a non-empty `TAURI_SIGNING_PRIVATE_KEY`, they automatically append `--config src-tauri/tauri.updater.conf.json` and output the installers for all three platforms, the macOS `.app.tar.gz`, and the corresponding `.sig` files.

---

## 3. Standard Release Process (Recommended: GitHub Actions Builds All Three Platforms)

Suppose you are releasing version **`0.2.0`** (tag **`v0.2.0`**). Follow these 5 steps in order:

### Step 1: Update the Version in 4 Places

Change the version to `0.2.0` in all of the following files:

1. `package.json` → `"version": "0.2.0"`
2. `src-tauri/tauri.conf.json` → `"version": "0.2.0"`
3. `src-tauri/Cargo.toml` → `version = "0.2.0"`
4. `src-tauri/Cargo.lock` → find the `name = "yierbubu"` section and update it to `version = "0.2.0"` (or run `cargo check --manifest-path src-tauri/Cargo.toml` once in an environment with Cargo to refresh it automatically)

> **Pitfall**: Ubuntu CI (`.github/workflows/linux.yml`) uses `cargo test --locked` and `--locked` builds. If you change `Cargo.toml` but forget to sync `Cargo.lock`, the Linux CI fails outright.

### Step 2: Commit and Push the Version Change + Tag

```powershell
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -m "chore: bump version to 0.2.0"
git push origin main

git tag v0.2.0
git push origin v0.2.0
```

### Step 3: Wait for CI on All Three Platforms and Download the Artifacts

In GitHub Actions, confirm that both of the following pipelines succeed:

- `Release Installers`(produces Windows NSIS + `.sig`, macOS Universal `.dmg` + `.app.tar.gz` + `.sig`)
- `Build Ubuntu 22.04+ Package`(produces Ubuntu 22.04+ `.deb` + `.sig` and verifies on 22.04 / 24.04)

Download the installers and `.sig` files for all three platforms from GitHub Release `v0.2.0` (or Actions Artifacts) into one local folder (for example `./release-v0.2.0`; nested subdirectories are fine, the script scans recursively):

- `YIERBUBU_0.2.0_x64-setup.exe` + `YIERBUBU_0.2.0_x64-setup.exe.sig`
- `YIERBUBU_0.2.0_universal.app.tar.gz` + `YIERBUBU_0.2.0_universal.app.tar.gz.sig`(and `YIERBUBU_0.2.0_universal.dmg`)
- `YIERBUBU_0.2.0_amd64.deb` + `YIERBUBU_0.2.0_amd64.deb.sig`

### Step 4: Generate the GitHub and GitCode Update Manifests in One Go

Run from the repo root:

```powershell
node scripts/generate-updater-manifests.mjs `
  --dir ./release-v0.2.0 `
  --version 0.2.0 `
  --notes "Release notes for this version" `
  --sync-repo
```

(For longer release notes, use `--notes-file ./release-notes.txt` instead of `--notes`.)

The script then verifies that the artifacts and `.sig` files for all three platforms are present, and automatically generates:

- `./release-v0.2.0/latest.json`(for GitHub Release only)
- `./release-v0.2.0/latest-gitcode.json`(for GitCode only)
- `updater/latest-gitcode.json`(written into the repo automatically by `--sync-repo`)

### Step 5: Upload the Manifest and Installers

1. **GitHub**:
   - Open the GitHub `v0.2.0` Release page, upload `./release-v0.2.0/latest.json` as an attachment to that Release, and save/publish.
2. **GitCode**:
   - Open `https://gitcode.com/RedIce007/YIERBUBU` and create the Tag / Release `v0.2.0`;
   - Upload the installer attachments: `YIERBUBU_0.2.0_x64-setup.exe`, `YIERBUBU_0.2.0_universal.app.tar.gz`, `YIERBUBU_0.2.0_amd64.deb` (it is recommended to also upload `YIERBUBU_0.2.0_universal.dmg` for manual download). **There is no need to upload `.sig` or `latest.json`**.
   - Commit and push the updated `updater/latest-gitcode.json` to the `main` branch (pushed to both GitCode and GitHub):
     ```powershell
     git add updater/latest-gitcode.json
     git commit -m "chore: update updater manifest for v0.2.0"
     git push
     ```

---

## 4. Alternative: Manual Local Packaging on Three Machines

If you do not use GitHub Actions, copy the **same** `yierbubu.key` to all three machines, pass the private key via environment variable, package on each, then gather the results into one directory and run steps 4 and 5 from section 3.

### Windows (NSIS)

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content -Raw "$env:USERPROFILE\.tauri\yierbubu.key"
# If the key has a password, uncomment the next line:
# $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "your-password"
npm run tauri:build -- --config src-tauri/tauri.updater.conf.json
```

Artifacts are in `src-tauri/target/release/bundle/nsis/`: `*-setup.exe` and `*-setup.exe.sig`.

### macOS (Universal `.app.tar.gz` + `.dmg`)

```bash
export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/yierbubu.key)"
# export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="your-password"
npm run tauri:build -- --target universal-apple-darwin --bundles app --config src-tauri/tauri.updater.conf.json
npx tauri bundle --bundles dmg --target universal-apple-darwin
```

Artifacts are in `src-tauri/target/universal-apple-darwin/release/bundle/`:
- `dmg/*_universal.dmg`
- `macos/*.app.tar.gz` and `macos/*.app.tar.gz.sig` (rename them to share the `.dmg` prefix, for example `YIERBUBU_0.2.0_universal.app.tar.gz` and its `.sig`)

### Ubuntu (22.04 Baseline Recommended, `.deb`)

```bash
export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/yierbubu.key)"
# export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="your-password"
npm run tauri:build -- --bundles deb --config src-tauri/tauri.updater.conf.json -- --locked
```

Artifacts are in `src-tauri/target/release/bundle/deb/`: `*_amd64.deb` and `*_amd64.deb.sig`.

---

## 5. Quick Single-Platform Auto-Update Test (e.g. Using Only a Windows Machine)

If you only want to test end to end on Windows first ("check for updates → dialog → download progress → signature verification → overwrite install and restart"):

1. Complete section 2: generate the key and put the public key in `src-tauri/tauri.conf.json`;
2. Build a Windows NSIS installer from the current version (e.g. `0.1.0`) and install it locally (as the old version);
3. Temporarily change the version in the 4 places to `0.1.1` (no need to push, or only publish a test Release), build `0.1.1` with the private key, and put its `*-setup.exe` and `*.sig` in `./test-win`;
4. Add `--allow-partial` to generate a manifest with only the Windows entry:
   ```powershell
   node scripts/generate-updater-manifests.mjs --dir ./test-win --version 0.1.1 --notes "Auto-update test" --allow-partial --sync-repo
   ```
5. Upload the test installer to GitCode Release `v0.1.1` (or also to GitHub Release `v0.1.1` along with `latest.json`), and push `updater/latest-gitcode.json` to GitCode `main`;
6. Launch the locally installed `0.1.0` and verify on the Settings page:
   - In manual update mode there are no network requests by default;
   - Clicking "Check for Updates" shows a 2-button dialog ("Ignore", "Update"), without "Ignore This Version";
   - Switching to "Auto Update" triggers a check immediately;
   - On quit and relaunch, the automatic check shows a 3-button dialog ("Ignore This Version", "Ignore", "Update");
   - Clicking "Update" completes the download, signature verification, overwrite install, and automatic restart.

---

## 6. Troubleshooting Quick Reference

| Symptom | Cause and fix |
| --- | --- |
| Check for updates reports "Update check failed. Please check your network and try again" | 1) `plugins.updater.pubkey` in `tauri.conf.json` is empty or malformed; 2) both the GitCode and GitHub manifest URLs return 404 or time out. Check the terminal stderr log to locate the exact error. |
| Local `npm run build` fails with `EPERM` deleting `dist/YIERBUBU` | A process or file manager is holding the `dist/YIERBUBU` directory. Close whatever is using it, or delete the directory first, then build again. |
| Local `npm run tauri:build` complains `TAURI_SIGNING_PRIVATE_KEY` is missing | For normal development or unsigned builds, just run `npm run tauri:build` (do not add `--config src-tauri/tauri.updater.conf.json`). Only pass that config and the private-key environment variable when producing update-signed packages. |
| Ubuntu CI reports `Cargo.lock needs to be updated but --locked was passed` | The version or dependencies in `src-tauri/Cargo.toml` were changed without updating `src-tauri/Cargo.lock`. |
| Global keyboard & mouse sync stops working after a macOS auto-update | The current macOS package uses an ad-hoc signature (no paid certificate), so the binary hash changes after an update. In "System Settings → Privacy & Security → Input Monitoring", untick YIERBUBU and tick it again. |
| Windows machine has no global `cargo` command | This repo once used an isolated Rust toolchain in `study/.native-check-cache/`. Before running Cargo, temporarily set `CARGO_HOME` and `RUSTUP_HOME` to point at that directory. |
