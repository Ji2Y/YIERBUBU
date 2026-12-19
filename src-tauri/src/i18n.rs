//! Native UI language (tray / Dock / context menus, window titles, errors shown in Settings).
//!
//! English text is the lookup key: `tr("Hide Pet")`, or `trf("Could not … {error}", &[("error", &e)])`
//! for text with placeholders. Add the Chinese for new English text to `zh()`.

use std::sync::atomic::{AtomicU8, Ordering};

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    #[default]
    En,
    Zh,
}

// Lenient: an unknown value in a hand-edited settings file falls back to English instead of
// failing (and resetting) every other preference.
impl<'de> Deserialize<'de> for Language {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Ok(if value.eq_ignore_ascii_case("zh") {
            Language::Zh
        } else {
            Language::En
        })
    }
}

static CURRENT: AtomicU8 = AtomicU8::new(0);

pub fn set_language(language: Language) {
    CURRENT.store(language as u8, Ordering::Relaxed);
}

pub fn language() -> Language {
    if CURRENT.load(Ordering::Relaxed) == Language::Zh as u8 {
        Language::Zh
    } else {
        Language::En
    }
}

/// Translate English UI text into the current language.
pub fn tr(english: &'static str) -> &'static str {
    translate(language(), english)
}

/// Translate English UI text with `{name}` placeholders and fill them in.
pub fn trf(english: &'static str, vars: &[(&str, &dyn std::fmt::Display)]) -> String {
    fill(translate(language(), english), vars)
}

fn translate(language: Language, english: &'static str) -> &'static str {
    match language {
        Language::En => english,
        Language::Zh => zh(english).unwrap_or(english),
    }
}

fn fill(text: &str, vars: &[(&str, &dyn std::fmt::Display)]) -> String {
    let mut text = text.to_string();
    for (name, value) in vars {
        text = text.replace(&format!("{{{name}}}"), &value.to_string());
    }
    text
}

fn zh(english: &str) -> Option<&'static str> {
    Some(match english {
        "Archive contains empty or NUL entry name" => "压缩包中有空的或含 NUL 字符的条目名",
        "Forbidden path in archive: \"{raw}\"" => "压缩包中有不允许的路径：\"{raw}\"",
        "Invalid empty directory entry" => "无效的空目录条目",
        "Path traversal or non-canonical segment in \"{raw}\"" => "路径 \"{raw}\" 含有越级或不规范的片段",
        "Nested archive is not allowed: \"{normalized}\"" => "不允许嵌套压缩包：\"{normalized}\"",
        "Failed to decompress entry: {err}" => "解压条目失败：{err}",
        "Entry exceeds maximum allowed size ({limit} bytes)" => "条目超过允许的最大大小（{limit} 字节）",
        "Cannot read pack file: {err}" => "无法读取角色包文件：{err}",
        "Pack path is not a regular file" => "角色包路径不是普通文件",
        "Archive exceeds {MAX_ARCHIVE_BYTES} bytes limit" => "压缩包超过 {MAX_ARCHIVE_BYTES} 字节上限",
        "Failed to open pack file: {err}" => "打开角色包文件失败：{err}",
        "Invalid ZIP archive: {err}" => "无效的 ZIP 压缩包：{err}",
        "Archive contains too many entries (max {MAX_ARCHIVE_ENTRIES})" => "压缩包条目过多（最多 {MAX_ARCHIVE_ENTRIES} 个）",
        "Failed to inspect archive entry #{idx}: {err}" => "检查压缩包第 {idx} 个条目失败：{err}",
        "Invalid entry name in archive: {err}" => "压缩包中的条目名无效：{err}",
        "Symbolic links are forbidden in pack: \"{raw_name}\"" => "角色包中不允许符号链接：\"{raw_name}\"",
        "Duplicate archive entry (case-insensitive): \"{normalized}\"" => "压缩包条目重复（不区分大小写）：\"{normalized}\"",
        "Unexpected directory in archive: \"{normalized}\"" => "压缩包中有多余的目录：\"{normalized}\"",
        "Unexpected file in archive: \"{normalized}\"" => "压缩包中有多余的文件：\"{normalized}\"",
        "Total extracted size exceeds {MAX_EXTRACTED_BYTES} bytes" => "解压后总大小超过 {MAX_EXTRACTED_BYTES} 字节",
        "LICENSE.txt must be valid UTF-8 plain text" => "LICENSE.txt 必须是有效的 UTF-8 纯文本",
        "Archive is missing required manifest.json" => "压缩包缺少必需的 manifest.json",
        "Invalid manifest JSON: {err}" => "manifest JSON 无效：{err}",
        "Model is not declared by a member" => "模型未被任何成员声明",
        "Invalid model JSON in {rel}: {err}" => "{rel} 中的模型 JSON 无效：{err}",
        "Local file picker is not supported on this platform" => "当前平台暂不支持本地文件选择器",
        "Could not open the file picker dialog: {e}" => "无法打开文件选择对话框: {e}",
        "Choose Character Pack (.ybpack)" => "选择角色包 (.ybpack)",
        "YIERBUBU Character Pack (*.ybpack)" => "YIERBUBU 角色包 (*.ybpack)",
        "Failed to open the file picker dialog: {err}" => "打开文件选择对话框失败: {err}",
        "Failed to read the selected file: {e}" => "读取所选文件失败: {e}",
        "Failed to resolve the file path: {e}" => "解析文件路径失败: {e}",
        "Invalid file path encoding: {e}" => "文件路径编码无效: {e}",
        "Could not launch the system file picker: {e}" => "无法启动系统文件选择器: {e}",
        "YIERBUBU Character Pack" => "YIERBUBU 角色包",
        "System file picker not found (zenity or kdialog)" => "未找到系统文件选择器（zenity 或 kdialog）",
        "Installed pack index is corrupted: {err}" => "已安装角色包索引已损坏：{err}",
        "Failed to read pack index: {err}" => "读取角色包索引失败：{err}",
        "Failed to serialize pack index: {err}" => "序列化角色包索引失败：{err}",
        "Failed to write pack index: {err}" => "写入角色包索引失败：{err}",
        "Cannot install pack using reserved builtin. namespace" => "不能安装使用保留命名空间 builtin. 的角色包",
        "Character pack \"{pack_id}\" is already installed. Switch away from it and uninstall the old version before importing again" => "角色包 \"{pack_id}\" 已安装，请先切出并卸载旧版本后再重新导入",
        "Failed to create pack storage directory: {err}" => "创建角色包存储目录失败：{err}",
        "Pack directory already exists or is referenced by another pack" => "角色包目录已存在或已被其他角色包使用",
        "Stage mkdir failed: {err}" => "创建临时目录失败：{err}",
        "Failed to finalize installed pack directory: {err}" => "完成角色包目录安装失败：{err}",
        "Invalid pack id \"{pack_id}\"" => "无效的角色包 ID \"{pack_id}\"",
        "Character pack \"{pack_id}\" is not installed" => "角色包 \"{pack_id}\" 未安装",
        "Installed pack directory entry is invalid" => "已安装角色包的目录记录无效",
        "Installed pack manifest missing or unreadable: {err}" => "已安装角色包的 manifest 缺失或无法读取：{err}",
        "Installed pack manifest JSON corrupted: {err}" => "已安装角色包的 manifest JSON 已损坏：{err}",
        "Installed pack model {rel} missing or unreadable: {err}" => "已安装角色包的模型 {rel} 缺失或无法读取：{err}",
        "Installed pack model {rel} JSON corrupted: {err}" => "已安装角色包的模型 {rel} JSON 已损坏：{err}",
        "Installed pack manifest ID does not match index record" => "已安装角色包的 manifest ID 与索引记录不一致",
        "Built-in character packs cannot be uninstalled" => "内置角色包不支持卸载",
        "Switch to another character pack before uninstalling the current one" => "请先切换到其他角色包后再卸载当前包",
        "Invalid pack directory record" => "无效的角色包目录记录",
        "Failed to remove pack files: {err}" => "删除角色包文件失败：{err}",
        "Saved character selection is malformed; restored the built-in character" => "保存的角色选择格式异常，已恢复为内置角色",
        "Built-in character member \"{bad_member}\" is invalid; restored the default built-in character" => "内置角色成员 \"{bad_member}\" 无效，已恢复为默认内置角色",
        "Member \"{bad_member}\" not found in character pack \"{bad_pack}\"; restored the built-in character" => "角色包 \"{bad_pack}\" 中未找到成员 \"{bad_member}\"，已恢复为内置角色",
        "Character pack \"{bad_pack}\" was removed; restored the built-in character" => "角色包 \"{bad_pack}\" 已被移除，已恢复为内置角色",
        "Character pack \"{bad_pack}\" is corrupted or incompatible ({code}); restored the built-in character" => "角色包 \"{bad_pack}\" 损坏或不兼容（{code}），已恢复为内置角色",
        "Yier" => "一二",
        "Bubu" => "布布",
        "Hand Over to {name}" => "让{name}交班",
        "Touch Up Makeup" => "补妆",
        "Pick Nose" => "抠鼻屎",
        "Disable Click-Through" => "关闭鼠标穿透",
        "Enable Click-Through" => "开启鼠标穿透",
        "Hide Pet" => "隐藏桌宠",
        "Show Pet" => "显示桌宠",
        "Resume Input Response" => "恢复键鼠响应",
        "Pause Input Response" => "暂停键鼠响应",
        "Yier & Bubu · Settings" => "一二和布布 · 设置",
        "Yier & Bubu · Update Available" => "一二和布布 · 发现新版本",
        "Pet Menu" => "桌宠快捷菜单",
        "Change launch at login from the pet's Settings." => "请从桌宠设置调整开机自启动。",
        "Launch-at-login setting is being updated. Please wait." => "正在更新开机自启动设置，请稍候。",
        "Could not update launch at login: {error}" => "无法更新开机自启动：{error}",
        "Change input sync from the pet's Settings" => "请从桌宠设置调整键鼠同步",
        "Pet window not found" => "找不到桌宠窗口",
        "This size is not supported" => "不支持这个尺寸",
        "Opacity must be between 10% and 100%" => "透明度需在 10% 到 100% 之间",
        "Reminder interval must be at least 1 minute" => "提醒间隔至少为 1 分钟",
        "Camera timings are out of range" => "摄像头时间设置超出范围",
        "Eat Cup Noodles" => "吃泡面",
        "Eat Drumstick" => "吃鸡腿",
        "Drink Hot Tea" => "喝热茶",
        "Drink Bubble Tea" => "喝珍珠奶茶",
        "Cheek Rub" => "揉脸",
        "Stretch" => "伸懒腰",
        "Whistle" => "吹口哨",
        "Settings…" => "设置…",
        "Reset Position" => "重置位置",
        "Quit" => "退出",
        "Eat" => "吃点啥",
        "Drink" => "喝点啥",
        "Do" => "做点啥",
        "Interact" => "互动",
        "Yier & Bubu" => "一二和布布",
        "Open the menu from the pet" => "请从桌宠打开菜单",
        "Change size from the pet menu" => "请从桌宠菜单调整尺寸",
        "Use the pet menu for this action" => "请从桌宠菜单操作",
        "Pet menu not found" => "找不到桌宠菜单",
        "Enable game mode from the pet's Settings." => "请从桌宠设置开启游戏模式。",
        "Game mode is already enabled." => "游戏模式已开启。",
        "YIERBUBU is restarting." => "YIERBUBU 正在重启。",
        "Could not restart YIERBUBU: {error}" => "无法重启 YIERBUBU：{error}",
        "Could not locate the YIERBUBU executable: {error}" => "无法找到 YIERBUBU 程序：{error}",
        "Could not request Windows administrator permission: {error}" => "无法请求 Windows 管理员权限：{error}",
        "Administrator authorization was canceled." => "已取消管理员授权。",
        "Could not restart YIERBUBU as administrator: {error}" => "无法以管理员身份重启 YIERBUBU：{error}",
        "Native pet frames are only supported on the X11 main window" => "桌宠原生帧仅支持 X11 主窗口",
        "Missing raw frame data" => "缺少原始帧数据",
        "Pet frame header is incomplete" => "桌宠帧头不完整",
        "Pet frame size or opacity is invalid" => "桌宠帧尺寸或透明度无效",
        "Update check failed. Check your network and try again" => "检查更新失败，请检查网络后重试",
        "Installing update. Please wait" => "正在安装更新，请稍候",
        "This dialog does not support skipping a version" => "当前弹窗不支持忽略版本",
        "No update available to install" => "没有可安装的更新",
        "Update download failed. Check your network and try again." => "下载更新失败，请检查网络后重试。",
        "Update installation failed. Please try again." => "安装更新失败，请重试。",
        "Failed to initialize COM: {hr}" => "初始化 COM 失败：{hr}",
        "Could not get the current user token: {error}" => "无法获取当前用户令牌：{error}",
        "Could not read the current user SID length." => "无法读取当前用户 SID 长度。",
        "Could not read current user info: {error}" => "无法读取当前用户信息：{error}",
        "Could not format the current user SID: {error}" => "无法格式化当前用户 SID：{error}",
        "Could not decode the current user SID: {error}" => "无法解码当前用户 SID：{error}",
        "Could not connect to Windows Task Scheduler: {error}" => "无法连接 Windows 任务计划程序：{error}",
        "Could not connect to the local Task Scheduler service: {error}" => "无法连接本机任务计划服务：{error}",
        "Could not open the Task Scheduler root folder: {error}" => "无法打开任务计划程序根目录：{error}",
        "Could not read the game mode autostart task: {error}" => "无法读取游戏模式自启动任务：{error}",
        "Could not read the enabled state of the game mode autostart task: {error}" => "无法读取游戏模式自启动任务的启用状态：{error}",
        "The current executable path contains unsupported characters." => "当前程序路径包含无法处理的字符。",
        "Could not create the task definition: {error}" => "无法创建任务定义：{error}",
        "Could not read task registration info: {error}" => "无法读取任务注册信息：{error}",
        "Could not set the task author: {error}" => "无法设置任务作者：{error}",
        "Could not set the task description: {error}" => "无法设置任务描述：{error}",
        "Could not read task principal settings: {error}" => "无法读取任务主体设置：{error}",
        "Could not set the task principal ID: {error}" => "无法设置任务主体 ID：{error}",
        "Could not set the task user: {error}" => "无法设置任务用户：{error}",
        "Could not set the task logon type: {error}" => "无法设置任务登录类型：{error}",
        "Could not set run with highest privileges: {error}" => "无法设置最高权限运行：{error}",
        "Could not read task run settings: {error}" => "无法读取任务运行设置：{error}",
        "Could not enable the task: {error}" => "无法启用任务：{error}",
        "Could not set the on-battery policy: {error}" => "无法设置电池供电策略：{error}",
        "Could not set the switch-to-battery policy: {error}" => "无法设置切换电池策略：{error}",
        "Could not set manual run permission: {error}" => "无法设置手动运行权限：{error}",
        "Could not set the missed-trigger policy: {error}" => "无法设置错过触发策略：{error}",
        "Could not remove the task time limit: {error}" => "无法取消任务超时限制：{error}",
        "Could not set the single-instance policy: {error}" => "无法设置单实例策略：{error}",
        "Could not read the task trigger collection: {error}" => "无法读取任务触发器集合：{error}",
        "Could not create the startup retry trigger: {error}" => "无法创建启动重试触发器：{error}",
        "Could not set the startup retry delay: {error}" => "无法设置启动重试延迟：{error}",
        "Could not set the task failure restart policy: {error}" => "无法设置任务失败重启策略：{error}",
        "Could not create the logon trigger: {error}" => "无法创建登录触发器：{error}",
        "Could not set the logon trigger condition: {error}" => "无法设置登录触发条件：{error}",
        "Could not read the task action collection: {error}" => "无法读取任务操作集合：{error}",
        "Could not create the launch action: {error}" => "无法创建启动操作：{error}",
        "Could not convert the launch action: {error}" => "无法转换启动操作：{error}",
        "Could not set the launch program path: {error}" => "无法设置启动程序路径：{error}",
        "Could not set the task launch arguments: {error}" => "无法设置任务启动参数：{error}",
        "Could not set the working directory: {error}" => "无法设置工作目录：{error}",
        "Could not register the game mode autostart task: {error}" => "无法注册游戏模式自启动任务：{error}",
        "Could not delete the game mode autostart task: {error}" => "无法删除游戏模式自启动任务：{error}",
        "Could not wait for the administrator operation to finish." => "无法等待管理员权限操作完成。",
        "Updating game mode autostart timed out. Please try again." => "更新游戏模式自启动超时，请重试。",
        "Failed while waiting for the administrator operation: {error}" => "等待管理员权限操作失败：{error}",
        "Could not read the administrator operation result: {error}" => "无法读取管理员操作结果：{error}",
        "Failed to register the game mode autostart task. Please try again." => "注册游戏模式自启动任务失败，请重试。",
        "Failed to remove the game mode autostart task. Please try again." => "移除游戏模式自启动任务失败，请重试。",
        "Could not write the launch-at-login registry entry: {error}" => "无法写入开机自启动注册表：{error}",
        "Could not save the launch-at-login entry: {error}" => "无法保存开机自启动项：{error}",
        "Could not open the launch-at-login registry key: {error}" => "无法打开开机自启动注册表：{error}",
        "Could not remove the launch-at-login entry: {error}" => "无法移除开机自启动项：{error}",
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_leniently() {
        let parse = |json: &str| serde_json::from_str::<Language>(json).unwrap();
        assert_eq!(parse("\"zh\""), Language::Zh);
        assert_eq!(parse("\"en\""), Language::En);
        assert_eq!(parse("\"fr\""), Language::En);
        assert_eq!(serde_json::to_string(&Language::Zh).unwrap(), "\"zh\"");
    }

    // Tests run in parallel, so they never touch the global language.
    #[test]
    fn translates_and_fills_placeholders() {
        assert_eq!(translate(Language::En, "Yier & Bubu"), "Yier & Bubu");
        assert_eq!(translate(Language::Zh, "Yier & Bubu"), "一二和布布");
        assert_eq!(translate(Language::Zh, "Untranslated"), "Untranslated");
        assert_eq!(fill("{a} and {b}", &[("a", &1), ("b", &"x")]), "1 and x");
    }

    #[test]
    fn keeps_the_original_chinese_wording() {
        let zh = |english| translate(Language::Zh, english);
        let hand_over = |name| fill(zh("Hand Over to {name}"), &[("name", &name)]);
        assert_eq!(hand_over(zh("Bubu")), "让布布交班");
        assert_eq!(hand_over(zh("Yier")), "让一二交班");
        assert_eq!(hand_over("Sprout"), "让Sprout交班");
        assert_eq!(zh("Touch Up Makeup"), "补妆");
        assert_eq!(zh("Enable Click-Through"), "开启鼠标穿透");
        assert_eq!(zh("Pause Input Response"), "暂停键鼠响应");
        assert_eq!(zh("Settings…"), "设置…");
        assert_eq!(zh("Yier & Bubu · Settings"), "一二和布布 · 设置");
        assert_eq!(
            fill(
                zh("Character pack \"{bad_pack}\" was removed; restored the built-in character"),
                &[("bad_pack", &"example.sprouts")],
            ),
            "角色包 \"example.sprouts\" 已被移除，已恢复为内置角色"
        );
    }

    /// Every `tr("…")` / `trf("…", …)` literal in the crate has Chinese with the same placeholders.
    #[test]
    fn every_native_string_has_chinese() {
        fn placeholders(text: &str) -> Vec<&str> {
            let mut names: Vec<&str> = text
                .match_indices('{')
                .filter_map(|(start, _)| {
                    let rest = &text[start + 1..];
                    let end = rest.find('}')?;
                    let name = &rest[..end];
                    (!name.is_empty()
                        && name.chars().all(|c| c == '_' || c.is_ascii_alphanumeric()))
                    .then_some(name)
                })
                .collect();
            names.sort_unstable();
            names.dedup();
            names
        }
        fn sources(dir: &std::path::Path, out: &mut Vec<std::path::PathBuf>) {
            for entry in std::fs::read_dir(dir).unwrap() {
                let path = entry.unwrap().path();
                if path.is_dir() {
                    sources(&path, out);
                } else if path.extension().is_some_and(|ext| ext == "rs") {
                    out.push(path);
                }
            }
        }

        let mut files = Vec::new();
        sources(
            &std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src"),
            &mut files,
        );
        let mut checked = 0;
        let mut missing = Vec::new();
        for file in files {
            if file.ends_with("i18n.rs") {
                continue;
            }
            let source = std::fs::read_to_string(&file).unwrap();
            for (start, _) in source.match_indices("tr") {
                let before = source[..start].chars().next_back();
                if before.is_some_and(|c| c == '_' || c.is_ascii_alphanumeric()) {
                    continue;
                }
                let rest = &source[start + 2..];
                let rest = rest.strip_prefix('f').unwrap_or(rest);
                let Some(rest) = rest.strip_prefix('(') else {
                    continue;
                };
                let Some(rest) = rest.trim_start().strip_prefix('"') else {
                    continue;
                };
                // Unescape the Rust literal up to its closing quote.
                let mut english = String::new();
                let mut chars = rest.chars();
                while let Some(c) = chars.next() {
                    match c {
                        '"' => break,
                        '\\' => english.push(chars.next().unwrap()),
                        c => english.push(c),
                    }
                }
                checked += 1;
                match zh(&english) {
                    Some(chinese) if placeholders(chinese) == placeholders(&english) => {}
                    _ => missing.push(format!("{}: {english}", file.display())),
                }
            }
        }
        assert!(checked > 100, "found only {checked} translated strings");
        assert!(
            missing.is_empty(),
            "missing or mismatched Chinese:\n{}",
            missing.join("\n")
        );
    }
}
