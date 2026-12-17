# Ubuntu 22.04 / 24.04 Build and Install

This port targets Ubuntu 22.04 / 24.04 amd64 with GNOME in an **Ubuntu on Xorg (X11)** session, using Tauri 2 / WebKitGTK 4.1. Release packages are built on **Ubuntu 22.04** to keep system library requirements low, with install and dynamic library checks configured on both versions. The Linux backend, packaging configuration, and build tests are in place, but Linux CI and real-hardware acceptance on Ubuntu are still pending. This file keeps its original name so existing links continue to work; 22.04 notes are also in the [Ubuntu 22.04 notes](ubuntu-22.04.md).

The Windows installer does not run on Ubuntu. Rebuild on Ubuntu, or use the `.deb` produced by the Ubuntu build workflow.

## Desktop Session

Check in a terminal:

```bash
echo "$XDG_SESSION_TYPE"
```

To use global keyboard & mouse sync, log out, select your username on the login screen, click the gear icon and choose **Ubuntu on Xorg**, then enter your password. Checking again should print `x11`. If the option is missing on the login screen, make sure the Ubuntu Xorg session is installed.

| Feature | Expected behavior on X11 | Wayland limitation |
| --- | --- | --- |
| Two characters, idle animations, head rubbing, Settings | Works | In-window interaction works; rendering needs verification on real hardware |
| Keyboard & mouse sync while typing in other apps | XInput 2.1 raw event listening | Not implemented in this port; only input inside the pet window is handled |
| Dragging, always on top, position memory, click-through | Handled by the X11 window manager; needs real-hardware acceptance | Controlled by the compositor; may be unsupported |
| Right-click menu | Native GTK menu | Native GTK menu; needs real-hardware acceptance |
| System tray | Requires AppIndicator support | Also requires AppIndicator support |

Setting only `GDK_BACKEND=x11` does not give a Wayland session global input capability. The app detects Wayland sessions and explains the limitation in Settings; it does not request root or read `/dev/input`.

## Install Build Dependencies

The following commands apply to Ubuntu 22.04 / 24.04. First enable the Universe repository and refresh the package index, then install the build dependencies:

```bash
sudo apt update
sudo apt install -y software-properties-common
sudo add-apt-repository -y universe
sudo apt update
sudo apt install -y build-essential pkg-config curl wget file \
  libwebkit2gtk-4.1-dev libxdo-dev libssl-dev \
  libayatana-appindicator3-dev librsvg2-dev libx11-dev libxi-dev
```

The dependency list follows the [Tauri Linux prerequisites](https://v2.tauri.app/start/prerequisites/#linux), plus the components needed by the X11 input backend.

On Ubuntu 22.04, [the jammy-updates repository provides `libwebkit2gtk-4.1-dev`](https://packages.ubuntu.com/jammy-updates/libwebkit2gtk-4.1-dev). If apt cannot locate the package, make sure the Universe, updates, and security repositories for your release are enabled, then run `sudo apt update` again. Use WebKitGTK **4.1**; do not substitute 4.0 or mix in repositories from other Ubuntu releases.

Install Node.js 22 and npm (available from the [Node.js website](https://nodejs.org/en/download)), then verify:

```bash
node --version
npm --version
```

The Node.js version in Ubuntu 22.04's default repositories may be old. Make sure you are actually using Node.js 22; do not build with the old system Node.js.

Install Rust stable:

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
. "$HOME/.cargo/env"
rustc --version
cargo --version
```

If Rust is already installed, update the toolchain with `rustup update stable`. The first install and build need network access to download dependencies.

## Run from Source

Copy the whole modified project to Ubuntu, for example to `~/Projects/YIERBUBU`; there is no need to copy the Windows `node_modules`, `dist`, `.npm-cache`, or `src-tauri/target`. Reinstall dependencies on Ubuntu:

```bash
cd ~/Projects/YIERBUBU
npm ci
npm run build
npm run tauri:dev
```

The directory here is only an example; adjust it to your actual location. Quit the pet from the right-click menu or the tray menu. Running only `npm run dev` gives a browser preview, which has no desktop background input capability.

## Build and Install the .deb

If you need compatibility with both 22.04 and 24.04, build on **Ubuntu 22.04**, then install the resulting `.deb` on the target system. A build made on 24.04 is only suitable for 24.04 and should not be treated as a 22.04-compatible package.

If you reuse a working directory previously compiled on 24.04, first run `cargo clean --manifest-path src-tauri/Cargo.toml` to remove old native artifacts, then build on 22.04. The CI Rust cache is also isolated by the 22.04 baseline to avoid restoring dependencies compiled on a newer system.

```bash
npm run tauri:build -- --bundles deb -- --locked
ls src-tauri/target/release/bundle/deb/
sudo apt install ./src-tauri/target/release/bundle/deb/*.deb
```

This should produce `YIERBUBU_0.1.0_amd64.deb` (the actual name depends on the directory contents). If there are several older packages, install only the one produced by this build. Using `apt install ./package-name.deb` also resolves runtime dependencies.

After installing, open **YIERBUBU** from the app list, or run this in a terminal:

```bash
yierbubu
```

A locally built binary can also be run directly:

```bash
./src-tauri/target/release/yierbubu
```

Running the app does not require `sudo`. Preferences are stored in `${XDG_CONFIG_HOME:-$HOME/.config}/local.yierbubu.app/desktop.json`. Launch at login uses the desktop session's XDG autostart mechanism.

CI build artifacts use Ubuntu 22.04 as the minimum system baseline and do not target older releases such as 20.04. According to [Tauri's Debian packaging notes](https://v2.tauri.app/distribute/debian/#limitations), building on the minimum target system avoids glibc requirements from newer systems; running across versions still requires installing dependencies and verifying, and compatibility cannot be obtained just by renaming the package or declaring dependencies.

## Tray and Recovery

Ubuntu GNOME needs the AppIndicator extension enabled to show the tray. If the tray is missing, install:

```bash
sudo apt install gnome-shell-extension-appindicator
```

Then log out and back in, and confirm in the system extension manager that AppIndicator is enabled.

After hiding the pet or turning on click-through, you can restore it from the tray. If the tray is not visible, launch YIERBUBU again from the app list or run `yierbubu`; the single-instance handler shows the existing pet and turns off click-through.

## Verification and Automated Builds

Run the input decoding and session detection tests:

```bash
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

Test key subscription in an isolated X11 server, without injecting keys into the real desktop:

```bash
sudo apt install -y xvfb xauth xdotool
xvfb-run -a cargo test --locked --manifest-path src-tauri/Cargo.toml \
  receives_raw_keys_on_x11 -- --ignored
```

The flow in `.github/workflows/linux.yml` is:

1. On Ubuntu 22.04 amd64, run frontend checks, Rust tests, and the Xvfb input test, then build the `.deb`.
2. Install the same package on Ubuntu 22.04 and 24.04 separately, and verify the SHA256 and the executable's dynamic library dependencies.
3. Only after the checks on both versions pass does a `v*` tag build attach the installer and checksum files to the GitHub Release.

The Actions build artifact is named `yierbubu-ubuntu-22.04-amd64-deb`, where 22.04 denotes the build baseline. Install and dynamic library checks are not the same as desktop interaction acceptance; the following behaviors still need to be verified on both versions. After the workflow is committed to the repository it must actually be triggered; it cannot be considered a passing build until then.

When running on real Ubuntu hardware for the first time, confirm that:

1. The background is transparent and character animations work, and the pet stays within the visible screen after dragging and scaling.
2. When typing in a text editor, letters, left/right modifier keys, and key releases are handled correctly; moving the mouse, clicking, and scrolling wake the pet.
3. The pet stops responding while Settings is open or when it is paused or hidden, and responds again after closing Settings, resuming, or showing it, with no stuck keys.
4. The right-click menu actions (shift handover, hide, pause, click-through, quit) and the tray actions (hide, pause, click-through, reset, quit) each run exactly once.
5. After hiding or enabling click-through, launching the app again restores visibility and clicks; preferences and position persist after a restart.
6. Relaunching after closing the app, autostart after logging out, and the status message when logging in from Wayland all behave as expected.

A test package based on the original Linux port has been verified on Ubuntu 24.04 amd64, GNOME Xorg, an RTX 6000 Ada, and the proprietary NVIDIA driver for scaling below 100% and for animation rendering with key projection on and off. After merging the current main branch, real-hardware retesting is still needed, and Ubuntu 22.04 install and desktop behavior must be verified separately.

On Xorg, the transparent window is rendered by GTK/Cairo, and the pet and key projection share the same frame. The projection reuses the existing keycap and character colors, and the light beam and fade-out are drawn on Canvas.
