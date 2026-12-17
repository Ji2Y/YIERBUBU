# Ubuntu 22.04 Compatibility Notes

The Linux release package is now built on a **Ubuntu 22.04 amd64** baseline, with Ubuntu 24.04 kept as an install-compatibility check target. The workflow still needs to be verified on Linux CI and real hardware.

For the full guide to installing dependencies, running from source, packaging, and desktop usage, see the [Ubuntu 22.04 / 24.04 guide](ubuntu-24.04.md).

On 22.04, make sure that:

- You use an **Ubuntu on Xorg (X11)** session to get global keyboard & mouse sync. Under Wayland, the pet currently only responds to input inside its own window.
- The Universe, updates, and security repositories for your release are enabled before you install `libwebkit2gtk-4.1-dev`. Tauri 2 uses WebKitGTK 4.1; 4.0 is not a substitute.
- You use Node.js 22, npm, and Rust stable. The default system Node.js on 22.04 may not meet the project's build requirements.
- If you need to support both 22.04 and 24.04, **build on 22.04**. Do not reuse packages previously built on 24.04.

Once the dependencies are ready, run this in the project directory on Ubuntu 22.04:

```bash
npm ci
npm run tauri:build -- --bundles deb -- --locked
sudo apt install ./src-tauri/target/release/bundle/deb/*.deb
```

After installing, run `yierbubu` or launch it from the app list. CI uses the same 22.04-built `.deb` to check installation and dynamic library dependencies on both systems, and tagged releases only go out after those checks pass.

Choosing 22.04 as the build baseline follows [Tauri's advice on Debian/Ubuntu binary compatibility](https://v2.tauri.app/distribute/debian/#limitations). The required WebKitGTK 4.1 development package is available from the [Ubuntu jammy-updates repository](https://packages.ubuntu.com/jammy-updates/libwebkit2gtk-4.1-dev).
