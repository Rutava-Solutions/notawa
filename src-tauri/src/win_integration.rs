use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowsIntegrationStatus {
    pub supported: bool,
    pub context_menu_enabled: bool,
    pub default_app_registered: bool,
    pub exe_path: String,
}

#[cfg(target_os = "windows")]
const SUPPORTED_EXTS: &[&str] = &[
    ".txt", ".log", ".md", ".markdown", ".note", ".html", ".htm", ".csv", ".tsv", ".json", ".svg",
    ".xlsx", ".xls", ".docx", ".doc",
];

#[cfg(target_os = "windows")]
pub fn get_integration_status() -> WindowsIntegrationStatus {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let exe_path = std::env::current_exe()
        .ok()
        .and_then(|p| p.to_str().map(|s| s.to_string()))
        .unwrap_or_default();

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let ctx_enabled = hkcu
        .open_subkey("Software\\Classes\\SystemFileAssociations\\.txt\\shell\\OpenWithNotawa")
        .is_ok();
    let reg_app = hkcu
        .open_subkey("Software\\RegisteredApplications")
        .and_then(|k| k.get_value::<String, _>("Notawa"))
        .is_ok();

    WindowsIntegrationStatus {
        supported: true,
        context_menu_enabled: ctx_enabled,
        default_app_registered: reg_app,
        exe_path,
    }
}

#[cfg(not(target_os = "windows"))]
pub fn get_integration_status() -> WindowsIntegrationStatus {
    WindowsIntegrationStatus {
        supported: false,
        context_menu_enabled: false,
        default_app_registered: false,
        exe_path: String::new(),
    }
}

#[cfg(target_os = "windows")]
pub fn set_context_menu(enabled: bool) -> Result<WindowsIntegrationStatus, String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let exe_path = std::env::current_exe()
        .map_err(|e| format!("Failed resolving Notawa executable path: {}", e))?
        .to_string_lossy()
        .to_string();

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);

    if enabled {
        let icon_val = format!("{},0", exe_path);
        let cmd_val = format!("\"{}\" \"%1\"", exe_path);
        for ext in SUPPORTED_EXTS {
            let base_path = format!(
                "Software\\Classes\\SystemFileAssociations\\{}\\shell\\OpenWithNotawa",
                ext
            );
            let (shell_key, _) = hkcu
                .create_subkey(&base_path)
                .map_err(|e| format!("Registry write failed for {}: {}", ext, e))?;
            shell_key
                .set_value("", &"Open with Notawa")
                .map_err(|e| format!("Registry value failed: {}", e))?;
            shell_key
                .set_value("Icon", &icon_val)
                .map_err(|e| format!("Registry icon failed: {}", e))?;

            let (cmd_key, _) = shell_key
                .create_subkey("command")
                .map_err(|e| format!("Registry command failed: {}", e))?;
            cmd_key
                .set_value("", &cmd_val)
                .map_err(|e| format!("Registry command value failed: {}", e))?;
        }
    } else {
        for ext in SUPPORTED_EXTS {
            let base_path = format!(
                "Software\\Classes\\SystemFileAssociations\\{}\\shell\\OpenWithNotawa",
                ext
            );
            let _ = hkcu.delete_subkey_all(&base_path);
        }
    }

    Ok(get_integration_status())
}

#[cfg(not(target_os = "windows"))]
pub fn set_context_menu(_enabled: bool) -> Result<WindowsIntegrationStatus, String> {
    Err("Windows Explorer right-click integration is only available on Windows.".to_string())
}

#[cfg(target_os = "windows")]
pub fn register_and_open_default_apps() -> Result<WindowsIntegrationStatus, String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let exe_path = std::env::current_exe()
        .map_err(|e| format!("Failed resolving Notawa executable path: {}", e))?
        .to_string_lossy()
        .to_string();

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let icon_val = format!("{},0", exe_path);
    let cmd_val = format!("\"{}\" \"%1\"", exe_path);

    // 1. ProgID: HKCU\Software\Classes\Notawa.Document
    let (prog_key, _) = hkcu
        .create_subkey("Software\\Classes\\Notawa.Document")
        .map_err(|e| format!("Failed registering Notawa ProgID: {}", e))?;
    prog_key
        .set_value("", &"Notawa Document")
        .map_err(|e| e.to_string())?;
    let (prog_icon, _) = prog_key
        .create_subkey("DefaultIcon")
        .map_err(|e| e.to_string())?;
    prog_icon
        .set_value("", &icon_val)
        .map_err(|e| e.to_string())?;
    let (prog_cmd, _) = prog_key
        .create_subkey("shell\\open\\command")
        .map_err(|e| e.to_string())?;
    prog_cmd
        .set_value("", &cmd_val)
        .map_err(|e| e.to_string())?;

    // 2. Capabilities + FileAssociations
    let (cap_key, _) = hkcu
        .create_subkey("Software\\Notawa\\Capabilities")
        .map_err(|e| format!("Failed registering Capabilities: {}", e))?;
    cap_key
        .set_value("ApplicationName", &"Notawa")
        .map_err(|e| e.to_string())?;
    cap_key
        .set_value(
            "ApplicationDescription",
            &"Lightweight file reader and dual-view editor for text, Markdown, Notawa Notes, HTML, CSV, JSON, SVG, Excel, and Word documents.",
        )
        .map_err(|e| e.to_string())?;

    let (assoc_key, _) = cap_key
        .create_subkey("FileAssociations")
        .map_err(|e| e.to_string())?;

    for ext in SUPPORTED_EXTS {
        assoc_key
            .set_value(ext, &"Notawa.Document")
            .map_err(|e| e.to_string())?;

        let open_with_path = format!("Software\\Classes\\{}\\OpenWithProgids", ext);
        if let Ok((ow_key, _)) = hkcu.create_subkey(&open_with_path) {
            let _ = ow_key.set_value("Notawa.Document", &"");
        }
    }

    // 3. RegisteredApplications entry so Notawa shows in Windows Default Apps
    let (reg_apps, _) = hkcu
        .create_subkey("Software\\RegisteredApplications")
        .map_err(|e| e.to_string())?;
    reg_apps
        .set_value("Notawa", &"Software\\Notawa\\Capabilities")
        .map_err(|e| e.to_string())?;

    // 4. Open Windows Default Apps settings so the user can confirm default associations
    let _ = std::process::Command::new("explorer.exe")
        .arg("ms-settings:defaultapps")
        .spawn();

    Ok(get_integration_status())
}

#[cfg(not(target_os = "windows"))]
pub fn register_and_open_default_apps() -> Result<WindowsIntegrationStatus, String> {
    Err("Default app registration is currently implemented for Windows.".to_string())
}
