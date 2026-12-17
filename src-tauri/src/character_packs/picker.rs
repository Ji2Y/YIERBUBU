use std::path::PathBuf;

/// Opens a native OS file dialog restricted to `.ybpack` character pack files.
/// Returns `Ok(None)` cleanly when the user cancels without any side effects.
pub fn pick_ybpack_file() -> Result<Option<PathBuf>, String> {
    #[cfg(windows)]
    {
        pick_windows()
    }
    #[cfg(target_os = "macos")]
    {
        pick_macos()
    }
    #[cfg(target_os = "linux")]
    {
        pick_linux()
    }
    #[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
    {
        Err("Local file picker is not supported on this platform".to_string())
    }
}

#[cfg(windows)]
fn pick_windows() -> Result<Option<PathBuf>, String> {
    use windows::{
        core::{PCWSTR, PWSTR},
        Win32::{
            Foundation::ERROR_CANCELLED,
            System::Com::{
                CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize,
                CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
            },
            UI::Shell::{
                Common::COMDLG_FILTERSPEC, FileOpenDialog, IFileOpenDialog, FOS_FILEMUSTEXIST,
                FOS_FORCEFILESYSTEM, FOS_PATHMUSTEXIST, SIGDN_FILESYSPATH,
            },
        },
    };

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    unsafe {
        let init_hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let should_uninit = init_hr.is_ok();

        let result = (|| -> Result<Option<PathBuf>, String> {
            let dialog: IFileOpenDialog =
                CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)
                    .map_err(|e| format!("Could not open the file picker dialog: {e}"))?;

            let title = to_wide("Choose Character Pack (.ybpack)");
            let _ = dialog.SetTitle(PCWSTR(title.as_ptr()));

            let opts = dialog.GetOptions().unwrap_or_default();
            let _ = dialog.SetOptions(
                opts | FOS_FILEMUSTEXIST | FOS_PATHMUSTEXIST | FOS_FORCEFILESYSTEM,
            );

            let label = to_wide("YIERBUBU Character Pack (*.ybpack)");
            let pattern = to_wide("*.ybpack");
            let specs = [COMDLG_FILTERSPEC {
                pszName: PCWSTR(label.as_ptr()),
                pszSpec: PCWSTR(pattern.as_ptr()),
            }];
            let _ = dialog.SetFileTypes(&specs);
            let _ = dialog.SetFileTypeIndex(1);

            match dialog.Show(None) {
                Ok(()) => {}
                Err(err) if err.code() == ERROR_CANCELLED.to_hresult() => return Ok(None),
                Err(err) => return Err(format!("Failed to open the file picker dialog: {err}")),
            }

            let item = dialog
                .GetResult()
                .map_err(|e| format!("Failed to read the selected file: {e}"))?;
            let raw_path: PWSTR = item
                .GetDisplayName(SIGDN_FILESYSPATH)
                .map_err(|e| format!("Failed to resolve the file path: {e}"))?;
            let path_str = raw_path
                .to_string()
                .map_err(|e| format!("Invalid file path encoding: {e}"))?;
            CoTaskMemFree(Some(raw_path.0 as *const _));
            Ok(Some(PathBuf::from(path_str)))
        })();

        if should_uninit {
            CoUninitialize();
        }
        result
    }
}

#[cfg(target_os = "macos")]
fn pick_macos() -> Result<Option<PathBuf>, String> {
    use std::process::Command;

    let script = r#"try
        POSIX path of (choose file of type {"ybpack"} with prompt "Choose Character Pack (.ybpack)")
    on error number -128
        return ""
    end try"#;
    let output = Command::new("osascript")
        .arg("-e")
        .arg(script)
        .output()
        .map_err(|e| format!("Could not launch the system file picker: {e}"))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }
    let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if text.is_empty() {
        Ok(None)
    } else {
        Ok(Some(PathBuf::from(text)))
    }
}

#[cfg(target_os = "linux")]
fn pick_linux() -> Result<Option<PathBuf>, String> {
    use std::process::Command;

    if let Ok(output) = Command::new("zenity")
        .args([
            "--file-selection",
            "--title=Choose Character Pack (.ybpack)",
            "--file-filter=YIERBUBU Character Pack (*.ybpack) | *.ybpack",
        ])
        .output()
    {
        if output.status.success() {
            let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
            return Ok(if text.is_empty() {
                None
            } else {
                Some(PathBuf::from(text))
            });
        }
        if output.status.code() == Some(1) {
            return Ok(None);
        }
    }

    if let Ok(output) = Command::new("kdialog")
        .args(["--getopenfilename", ".", "*.ybpack|YIERBUBU Character Pack"])
        .output()
    {
        if output.status.success() {
            let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
            return Ok(if text.is_empty() {
                None
            } else {
                Some(PathBuf::from(text))
            });
        }
        if output.status.code() == Some(1) {
            return Ok(None);
        }
    }

    Err("System file picker not found (zenity or kdialog)".to_string())
}
