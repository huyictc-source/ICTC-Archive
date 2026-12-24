use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContextMenuStatus {
    pub supported: bool,
    pub enabled: bool,
    pub executable: Option<String>,
}

#[cfg(windows)]
pub fn status() -> ContextMenuStatus {
    use winreg::RegKey;
    use winreg::enums::HKEY_CURRENT_USER;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let enabled = hkcu
        .open_subkey(r"Software\Classes\*\shell\ICTCArchive.Compress")
        .is_ok();
    let executable = std::env::current_exe()
        .ok()
        .map(|p| p.to_string_lossy().into_owned());

    ContextMenuStatus {
        supported: true,
        enabled,
        executable,
    }
}

#[cfg(windows)]
pub fn set_enabled(enable: bool) -> Result<ContextMenuStatus, String> {
    use winreg::RegKey;
    use winreg::enums::HKEY_CURRENT_USER;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let exts = [".zip", ".rar", ".7z", ".tar", ".gz", ".tgz", ".zst", ".zstd", ".tzst"];

    // Always clean legacy flat keys as well as cascade submenu keys
    let clean_all = || {
        let _ = hkcu.delete_subkey_all(r"Software\Classes\*\shell\ICTCArchive.Compress");
        let _ = hkcu.delete_subkey_all(r"Software\Classes\Directory\shell\ICTCArchive.Compress");
        let _ = hkcu.delete_subkey_all(r"Software\Classes\Applications\ictc-archive.exe");
        for ext in exts {
            let _ = hkcu.delete_subkey_all(format!(
                r"Software\Classes\SystemFileAssociations\{ext}\shell\ICTCArchive"
            ));
            for suffix in ["Open", "ExtractSmart", "ExtractHere", "ExtractFolder"] {
                let _ = hkcu.delete_subkey_all(format!(
                    r"Software\Classes\SystemFileAssociations\{ext}\shell\ICTCArchive.{suffix}"
                ));
            }
        }
    };

    clean_all();
    if !enable {
        return Ok(status());
    }

    let exe_path = std::env::current_exe()
        .map_err(|e| format!("unable to resolve current executable: {e}"))?;
    let exe_str = exe_path.to_string_lossy().into_owned();
    let icon_val = format!("{exe_str},0");

    // Compress files & directories
    for target in ["*", "Directory"] {
        let base = format!(r"Software\Classes\{target}\shell\ICTCArchive.Compress");
        let (k, _) = hkcu
            .create_subkey(&base)
            .map_err(|e| format!("registry write error: {e}"))?;
        k.set_value("", &"Compress with ICTC Archive")
            .map_err(|e| e.to_string())?;
        k.set_value("Icon", &icon_val).map_err(|e| e.to_string())?;
        let (k_cmd, _) = hkcu
            .create_subkey(format!(r"{base}\command"))
            .map_err(|e| e.to_string())?;
        k_cmd
            .set_value("", &format!("\"{exe_str}\" create \"%1.zip\" \"%1\""))
            .map_err(|e| e.to_string())?;
    }

    // Register in Windows "Open with..." menu for supported archive extensions
    let (app_key, _) = hkcu
        .create_subkey(r"Software\Classes\Applications\ictc-archive.exe")
        .map_err(|e| e.to_string())?;
    app_key
        .set_value("FriendlyAppName", &"ICTC Archive")
        .map_err(|e| e.to_string())?;
    let (app_icon, _) = hkcu
        .create_subkey(r"Software\Classes\Applications\ictc-archive.exe\DefaultIcon")
        .map_err(|e| e.to_string())?;
    app_icon.set_value("", &icon_val).map_err(|e| e.to_string())?;
    let (app_cmd, _) = hkcu
        .create_subkey(r"Software\Classes\Applications\ictc-archive.exe\shell\open\command")
        .map_err(|e| e.to_string())?;
    app_cmd
        .set_value("", &format!("\"{exe_str}\" \"%1\""))
        .map_err(|e| e.to_string())?;
    let (supported, _) = hkcu
        .create_subkey(r"Software\Classes\Applications\ictc-archive.exe\SupportedTypes")
        .map_err(|e| e.to_string())?;
    for ext in exts {
        supported.set_value(ext, &"").map_err(|e| e.to_string())?;
    }

    // Clean WinRAR-style Cascade Submenu ("ICTC Archive >") for all archive extensions
    let sub_items = [
        ("01_Open", "Open with ICTC Archive", format!("\"{exe_str}\" \"%1\"")),
        (
            "02_ExtractSmart",
            "Smart Extract",
            format!("\"{exe_str}\" extract --smart \"%1\""),
        ),
        (
            "03_ExtractHere",
            "Extract Here",
            format!("\"{exe_str}\" extract --here \"%1\""),
        ),
        (
            "04_ExtractFolder",
            "Extract to Folder",
            format!("\"{exe_str}\" extract --to-folder \"%1\""),
        ),
    ];

    for ext in exts {
        let menu_root =
            format!(r"Software\Classes\SystemFileAssociations\{ext}\shell\ICTCArchive");
        let (root_k, _) = hkcu.create_subkey(&menu_root).map_err(|e| e.to_string())?;
        root_k
            .set_value("MUIVerb", &"ICTC Archive")
            .map_err(|e| e.to_string())?;
        root_k
            .set_value("Icon", &icon_val)
            .map_err(|e| e.to_string())?;
        root_k
            .set_value("SubCommands", &"")
            .map_err(|e| e.to_string())?;

        for (sub_id, label, cmd) in &sub_items {
            let sub_base = format!(r"{menu_root}\shell\{sub_id}");
            let (sk, _) = hkcu.create_subkey(&sub_base).map_err(|e| e.to_string())?;
            sk.set_value("MUIVerb", label).map_err(|e| e.to_string())?;
            sk.set_value("Icon", &icon_val).map_err(|e| e.to_string())?;
            let (sk_cmd, _) = hkcu
                .create_subkey(format!(r"{sub_base}\command"))
                .map_err(|e| e.to_string())?;
            sk_cmd.set_value("", cmd).map_err(|e| e.to_string())?;
        }
    }

    Ok(status())
}

#[cfg(not(windows))]
pub fn status() -> ContextMenuStatus {
    ContextMenuStatus {
        supported: false,
        enabled: false,
        executable: None,
    }
}

#[cfg(not(windows))]
pub fn set_enabled(_enable: bool) -> Result<ContextMenuStatus, String> {
    Err("Windows Explorer context menu integration is available only on Windows.".to_owned())
}
